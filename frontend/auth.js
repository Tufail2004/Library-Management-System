const $ = (selector) => document.querySelector(selector);
const params = new URLSearchParams(location.search);
const money = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});
const inr = (rupees) => money.format(rupees);
const cash = (paise) => inr(paise / 100);
let me, settings;
function shortDate(value, zone = settings?.timeZone) {
  return value
    ? new Date(value).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: zone,
      })
    : "—";
}
function civil(value) {
  return shortDate(value, "UTC");
}
function today(value = new Date()) {
  return new Date(value).toLocaleDateString("sv-SE", { timeZone: settings.timeZone });
}
function stamp(value) {
  return value
    ? new Date(value).toLocaleString("en-IN", {
        timeZone: settings.timeZone,
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "—";
}
function go(url) {
  location.href = url;
}
function signOut() {
  sessionStorage.removeItem("token");
  location.replace("login.html");
}
for (const key of ["token", "role", "username", "loggedIn"]) localStorage.removeItem(key);
async function apiRequest(path, options = {}) {
  const headers = {};
  if (options.body) headers["Content-Type"] = "application/json";
  const token = sessionStorage.token;
  if (token) headers.Authorization = "Bearer " + token;
  const signal = AbortSignal.timeout(90000);
  const timeoutMessage = "The library server took too long to respond. It may still be starting. Wait a moment and retry.";
  let response;
  try {
    response = await fetch(API_BASE + path, {
      ...options,
      headers,
      signal,
    });
  } catch {
    throw Error(signal.aborted
      ? timeoutMessage
      : "Could not connect to the library API. Check your connection and retry. If this continues, ask your administrator to check the server and its allowed origins.");
  }
  if (response.status === 401 && token && token === sessionStorage.token && !path.startsWith("/auth/")) signOut();
  if ([502, 503, 504].includes(response.status))
    throw Error("The library service is temporarily unavailable. Wait a moment and retry.");
  const data = await response.json().catch(() => null);
  if (response.ok && signal.aborted) throw Error(timeoutMessage);
  if (!response.ok || !data) {
    const statusMessage = {
      401: path === "/auth/login" ? "Check your username, password and role, then try again." : "Please sign in again.",
      403: "You do not have permission for this request. Contact your administrator if you need access.",
      429: "Too many attempts. Wait a few minutes before trying again.",
    }[response.status];
    throw Error(data?.message || statusMessage || "The server could not complete this request. Please retry.");
  }
  return data;
}
const send = (path, data = {}, method = "POST") =>
  apiRequest(path, { method, body: JSON.stringify(data) });
function el(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children.filter((c) => c != null && c !== false));
  return node;
}
function icon(name) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const use = document.createElementNS(node.namespaceURI, "use");
  use.setAttribute("href", "icons.svg#" + name);
  node.setAttribute("aria-hidden", "true");
  node.append(use);
  return node;
}
function link(label, href, className = "", symbol) {
  const a = el("a", className, symbol && icon(symbol), label);
  a.href = href;
  return a;
}
function button(label, run, className = "ghost", symbol) {
  const b = el("button", className, symbol && icon(symbol), label);
  b.type = "button";
  b.addEventListener("click", () => busy(b, run));
  return b;
}
async function busy(b, run) {
  if (b.disabled) return;
  b.disabled = true;
  b.setAttribute("aria-busy", "true");
  try {
    await run();
  } catch (error) {
    toast(error.message, true);
  } finally {
    b.disabled = false;
    b.removeAttribute("aria-busy");
  }
}
function toast(text, error = false) {
  const t = el("div", error ? "toast error" : "toast", text);
  t.role = error ? "alert" : "status";
  const target = [...document.querySelectorAll("dialog[open]")].at(-1) || document.body;
  target.append(t);
  setTimeout(() => t.remove(), 5000);
}
function debounce(fn, delay = 300) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delay);
  };
}
function field(name, label, type = "text", value = "", required = false) {
  const select = Array.isArray(type);
  const input = el(select ? "select" : type === "textarea" ? "textarea" : "input");
  if (select)
    for (const choice of type) {
      const [v, l] = Array.isArray(choice) ? choice : [choice, choice];
      input.add(new Option(l, v));
    }
  else if (type !== "textarea") input.type = type;
  input.name = name;
  if (
    value !== undefined &&
    value !== null &&
    (!select || [...input.options].some((x) => x.value === String(value)))
  )
    input.value = value;
  input.required = required;
  if (type === "number") {
    input.min = 0;
    input.step = "0.01";
  }
  return el("label", "", label, input);
}
function modal(title, ...nodes) {
  const d = el(
    "dialog",
    "",
    el(
      "div",
      "row between",
      el("h2", "", title),
      button("Close", () => d.close(), "ghost small", "x")
    ),
    ...nodes
  );
  d.setAttribute("aria-label", title);
  d.onclose = () => {
    const messages = d.querySelectorAll(".toast");
    d.remove();
    const host = [...document.querySelectorAll("dialog[open]")].at(-1) || document.body;
    host.append(...messages);
  };
  document.body.append(d);
  d.showModal();
  return d;
}
function form(fields, label, run) {
  const submit = el("button", "", label);
  const error = el("div", "error");
  error.role = "alert";
  const f = el("form", "stack", ...fields, error, submit);
  f.onsubmit = (e) => {
    e.preventDefault();
    busy(submit, async () => {
      error.textContent = "";
      try {
        await run(Object.fromEntries(new FormData(f)), f);
      } catch (err) {
        error.textContent = err.message;
      }
    });
  };
  return f;
}
function ask(title, fields, label, run) {
  const d = modal(
    title,
    form(fields, label, async (data, f) => {
      await run(data, f);
      d.close();
    })
  );
  return d;
}
function table(headers, rows, empty = "No results for these filters.") {
  const tr = (cells, tag = "td") => el("tr", "", ...cells.map((c) => el(tag, "", c ?? "—")));
  const body = el("tbody", "", ...rows.map((row) => tr(row)));
  if (!rows.length) {
    body.append(tr([el("p", "muted", empty)]));
    body.querySelector("td").colSpan = headers.length;
  }
  return el("div", "table-wrap", el("table", "", el("thead", "", tr(headers, "th")), body));
}
function tabs(options, active, choose) {
  return el(
    "nav",
    "tabs",
    ...Object.entries(options).map(([id, label]) => {
      const b = button(label, () => choose(id), "ghost");
      if (active === id) b.setAttribute("aria-current", "page");
      return b;
    })
  );
}
function pill(text, tone = "green") {
  return el("span", "pill " + tone, text);
}
function stack(...children) {
  return el("div", "stack", ...children);
}
function row(...children) {
  return el("div", "row", ...children);
}
function card(title, ...children) {
  return el("section", "card stack", title && el("h2", "", title), ...children);
}
function grid(...children) {
  return el("div", "grid", ...children);
}
function pagination(data, load) {
  const { page, limit, total } = data;
  return el(
    "div",
    "row between",
    page > 1 ? button("Previous", () => load(page - 1)) : null,
    el(
      "span",
      "muted",
      "Page " + page + " of " + Math.max(1, Math.ceil(total / limit)) + " · " + total + " records"
    ),
    page * limit < total ? button("Next", () => load(page + 1)) : null
  );
}
async function render(target, load) {
  const id = Symbol();
  target.pending = id;
  const loader = el("div", "skeleton", "Loading…");
  loader.role = "status";
  target.replaceChildren(loader);
  try {
    const content = await load();
    if (target.pending === id) target.replaceChildren(content);
  } catch (e) {
    if (target.pending === id)
      target.replaceChildren(
        card(
          "Could not load",
          el("span", "error", e.message),
          button("Retry", () => render(target, load))
        )
      );
  }
}
