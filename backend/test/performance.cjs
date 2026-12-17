const { chromium } = require("playwright");
const { spawn } = require("node:child_process");
const isolated = require("./isolated");
const { setTimeout: delay } = require("node:timers/promises");

isolated(async ({ url, password }) => {
  const web = spawn(process.execPath, [require.resolve("../../frontend/serve")]);
  let browser;
  try {
    const origin = "http://127.0.0.1:8080/";
    for (let i = 0; i < 30; i++) {
      if (await fetch(origin).then(r => r.ok).catch(() => false)) break;
      await delay(50);
    }
    if (web.exitCode !== null) throw Error("Local frontend failed to start");
    const login = await fetch(url + "/auth/login", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "owner", role: "admin", password }),
    });
    const { token } = await login.json();
    if (!token) throw Error("Benchmark login failed");
    const headers = { Authorization: "Bearer " + token, "Content-Type": "application/json" };
    for (const [path, body] of [
      ["/books", { title: "Benchmark book", author: "Author", isbn: "123", totalCopies: 2 }],
      ["/members", { name: "Benchmark reader" }],
    ]) {
      const result = await fetch(url + path, { headers, method: "POST", body: JSON.stringify(body) });
      if (!result.ok) throw Error("Fixture failed " + path);
    }
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
    const page = await browser.newPage();
    await page.addInitScript(({ url, token }) => {
      window.API_BASE = url;
      sessionStorage.token = token;
    }, { url, token });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", {
      offline: false, latency: 60, downloadThroughput: 1500000, uploadThroughput: 750000,
    });
    const samples = {};
    function sample(key, value) { (samples[key] ||= []).push(value); }
    const ready = () => page.waitForFunction(() => {
      const main = document.querySelector("main");
      return main?.innerText.trim() && !document.querySelector(".skeleton");
    }, null, { polling: "raf", timeout: 10000 });
    for (let round = 0; round < 3; round++) {
      for (const route of ["index", "login", "register", "dashboard", "books", "members", "issue", "seats", "finance", "fines", "settings"]) {
        const t = performance.now();
        await page.goto(origin + route + ".html");
        if (route === "index") await page.waitForURL(/login/);
        await ready();
        if (await page.locator(".error").allTextContents().then(items => items.some(Boolean))) throw Error(route);
        sample("page " + route, performance.now() - t);
      }
      await page.getByRole("link", { name: "Dashboard", exact: true }).evaluate(a => a.click());
      await page.waitForSelector(".quick");
      const t = performance.now();
      await page.locator(".quick a").first().evaluate(a => a.click());
      await page.waitForSelector("dialog[open]");
      sample("quick action to dialog", performance.now() - t);
      await page.keyboard.press("Escape");
      const nav = performance.now();
      await page.locator("aside a[href='members.html']").evaluate(a => a.click());
      await page.waitForSelector("main table");
      sample("sidebar to members table", performance.now() - nav);
      for (const path of ["/account", "/notifications?count=1", "/reports/dashboard", "/books?page=1", "/seats/map", "/finance"]) {
        const t = performance.now();
        const r = await fetch(url + path, { headers });
        if (!r.ok) throw Error(path);
        await r.arrayBuffer();
        sample("api " + path, performance.now() - t);
      }
    }
    for (const [key, values] of Object.entries(samples))
      console.log(key, values.sort((a,b) => a-b)[1].toFixed(1));
  } finally {
    await browser?.close();
    web.kill();
  }
}).catch(error => { console.error(error); process.exitCode = 1; });
