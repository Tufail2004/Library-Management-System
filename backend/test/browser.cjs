const { chromium } = require("playwright");
const { spawn } = require("node:child_process");
const assert = require("node:assert/strict");
const isolated = require("./isolated");
isolated(async ({ url, password }) => {
  const errors = [];
  const web = spawn(process.execPath, [require.resolve("../../frontend/serve.js")], {
    stdio: "inherit",
  });
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
    const page = await browser.newPage();
    const origin = "http://127.0.0.1:8080/";
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("response", (r) => {
      if (r.status() >= 400) errors.push(r.status() + " " + new URL(r.url()).pathname);
    });
    page.setDefaultTimeout(4000);
    await page.addInitScript((base) => (window.API_BASE = base), url);
    await page.goto(origin + "login.html");
    await page.fill("[name=username]", "owner");
    await page.fill("[name=password]", password);
    await page.click("button:not([type])");
    await page.waitForURL(/dashboard/);
    const call = (path, b) => page.evaluate(([path, b]) => send(path, b), [path, b]);
    const m = await call("/members", { name: "Test Reader", email: "student@example.org" });
    const b = await call("/books", {
      title: "Test book",
      author: "An author",
      isbn: "1111",
      totalCopies: 2,
    });
    await call("/seats/bookings", {
      member: m._id,
      planType: "4hour",
      startTime: "06:00",
      chairNo: 1,
      amountPaid: 50,
      paymentMethod: "UPI",
    });
    await call("/issues", { bookId: b._id, memberId: m._id });
    async function open(route) {
      await page.goto(origin + route);
      await page.waitForLoadState("networkidle");
      const failure = await page.locator(".error").allTextContents();
      if (failure.some(Boolean)) errors.push(route + " " + failure.join(" "));
    }
    const widths = [320, 375, 425, 768, 1024, 1366, 1440, 1920];
    const check = async (route) => {
      await open(route);
      for (const width of widths) {
        await page.setViewportSize({ width, height: 900 });
        await page.waitForTimeout(45);
        const result = await page.evaluate(() => document.documentElement.scrollWidth);
        if (result > width) errors.push("overflow " + route + " " + width + " " + result);
        if (process.env.SCREENSHOT_DIR && route === "dashboard.html" && [375, 1366].includes(width)) {
          await page.waitForTimeout(250);
          await page.screenshot({
            path: process.env.SCREENSHOT_DIR + "/dash" + width + ".png",
            fullPage: true,
          });
        }
      }
      console.log(
        route,
        await page
          .locator("main")
          .innerText()
          .then((t) => t.slice(0, 40).replaceAll("\n", " "))
      );
    };
    for (const route of [
      "dashboard.html",
      "books.html",
      "members.html",
      "issue.html",
      "seats.html",
      "seats.html?tab=new",
      "seats.html?tab=admissions",
      "seats.html?tab=attendance",
      "seats.html?tab=waiting",
      "seats.html?tab=lockers",
      "seats.html?tab=reports",
      "fines.html",
      "fines.html?kind=charts",
      "finance.html",
      "settings.html",
      "login.html",
      "register.html",
    ])
      await check(route);
    await open("fines.html?kind=charts");
    assert.ok((await page.locator("canvas").count()) >= 4);
    await open("books.html");
    const click = (text) => page.getByRole("button", { name: text, exact: true }).first().click();
    await click("Details");
    await page.waitForSelector("dialog img.qr");
    await page.evaluate(() => {
      window.print = () => {
        window.printed = document.querySelectorAll(".paper .labels svg rect").length;
      };
    });
    await click("Print all / Save PDF");
    await page.waitForFunction(() => window.printed > 20);
    await page.keyboard.press("Escape");
    await open("members.html");
    await click("Profile");
    await page.waitForSelector("dialog img.qr");
    await click("Books");
    await page.waitForSelector("dialog table");
    await page.keyboard.press("Escape");
    await open("issue.html?return=1");
    await page.fill("[name=code]", b.copies[0].code);
    await click("Use code");
    await click("Return copy");
    await page.waitForSelector("text=Book returned");
    await open("issue.html?scan=1");
    await page.fill("[name=code]", b.copies[0].code);
    await click("Use code");
    await page.waitForSelector("text=Scan the member card.");
    await page.fill("[name=code]", m.memberId);
    await click("Use code");
    await click("Issue for 24 days");
    await page.waitForSelector("text=Issued C-");
    await open("seats.html?tab=new");
    await page.fill("[name=name]", "Another reader");
    await page.selectOption("[name=chairNo]", "2");
    await page.fill("[name=amountPaid]", "50.15");
    await click("Save admission");
    await page.waitForSelector("text=Admission saved");
    await page.keyboard.press("Escape");
    await open("books.html?new=1");
    await page.fill("dialog [name=title]", "A second book");
    await page.fill("dialog [name=author]", "An author");
    await page.fill("dialog [name=isbn]", "222");
    await click("Save book");
    await page.waitForSelector("text=A second book");
    await open("settings.html");
    for (const name of [
      "Library and policies",
      "Seats and shifts",
      "Staff accounts",
      "Activity log",
      "Data export",
    ]) {
      await click(name);
      await page.waitForTimeout(200);
    }
    await page.locator(".topbar select").selectOption("dark");
    await open("dashboard.html");
    assert.equal(await page.locator("html").getAttribute("data-theme"), "dark");
    await page.setViewportSize({ width: 375, height: 820 });
    await click("Toggle navigation");
    await page.keyboard.press("Escape");
    assert.equal(await page.locator("aside").isVisible(), false);
    await open("finance.html");
    for (const name of ["CSV", "Excel"]) {
      const downloaded = page.waitForEvent("download");
      await click(name);
      const file = await downloaded;
      console.log("download", file.suggestedFilename());
    }
    let releaseSummary, summaryRequest;
    const summaryPaused = new Promise((resolve) => (releaseSummary = resolve));
    const pauseSummary = (route) => {
      summaryRequest = summaryPaused.then(() => route.continue());
      return summaryRequest;
    };
    await page.route(url + "/finance", pauseSummary);
    try {
      const transactions = page.waitForRequest(
        (request) => new URL(request.url()).searchParams.get("kind") === "transactions"
      );
      await page.goto(origin + "finance.html?pending=1&category=Book+fines");
      await click("Transactions");
      assert.equal(new URL((await transactions).url()).searchParams.get("category"), "Book fines");
      releaseSummary();
      await page.waitForSelector('[name=category] option[value="Electricity"]', { state: "attached" });
      assert.equal(await page.locator("[name=category]").inputValue(), "Book fines");
    } finally {
      releaseSummary();
      await summaryRequest;
      await page.unroute(url + "/finance", pauseSummary);
    }
    await page.route("**/reports/dashboard", (route) =>
      route.fulfill({ status: 503, json: { message: "Service unavailable" } })
    );
    await page.goto(origin + "dashboard.html");
    await page.waitForSelector("text=Service unavailable");
    await page.unroute("**/reports/dashboard");
    await click("Retry");
    await page.waitForSelector("text=Quick actions");
    assert.equal(errors.pop(), "503 /api/reports/dashboard");
    for (const role of ["admin", "librarian"]) {
      const username = "demo_" + role;
      for (const screen of ["register", "login"]) {
        await page.goto(origin + screen + ".html");
        await page.fill("[name=username]", username);
        await page.fill("[name=password]", password);
        await page.selectOption("[name=role]", role);
        await page.click("button:not([type])");
        await page.waitForURL(screen === "register" ? /registered=1/ : /dashboard/);
      }
      await page.waitForSelector("text=Quick actions");
      if (role === "librarian") {
        await page.setViewportSize({ width: 1366, height: 900 });
        const nav = page.getByRole("navigation", { name: "Main navigation" });
        assert.equal(await nav.getByRole("link", { name: "Finance" }).count(), 0);
        for (const [name, path] of [
          ["Books", "books.html"],
          ["Members", "members.html"],
          ["Issue & Return", "issue.html"],
          ["Study centre", "seats.html"],
          ["Fines & Reports", "fines.html"],
          ["Settings", "settings.html"],
        ]) {
          await nav.getByRole("link", { name, exact: true }).click();
          await page.waitForURL(origin + path);
          await page.getByRole("heading", { name, exact: true, level: 1 }).waitFor();
          await page.locator("main .skeleton").first().waitFor({ state: "detached" });
          const messages = await page.locator("main .error").allTextContents();
          assert.deepEqual(messages.filter(Boolean), [], path);
        }
        await page.goto(origin + "finance.html");
        await page.waitForURL(origin + "dashboard.html");
        await page.waitForSelector("text=Quick actions");
      }
    }
    console.log("Browser errors", errors);
    assert.equal(errors.length, 0);
  } catch (e) {
    console.log("errors", errors);
    throw e;
  } finally {
    web.kill();
    await browser?.close();
  }
}).catch((e) => {
  console.error(e.message.slice(0, 400));
  process.exitCode = 1;
});
