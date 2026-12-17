const main = $("main");
const page = document.body.dataset.page;
const isMobile = matchMedia("(max-width: 900px)");
function iconButton(title, name, run) {
  const b = button("", run, "ghost icon", name);
  b.title = title;
  b.setAttribute("aria-label", title);
  return b;
}
function themeControl() {
  const control = field(
    "theme",
    "",
    [
      ["system", "System"],
      ["light", "Light"],
      ["dark", "Dark"],
    ],
    localStorage.theme
  );
  const select = control.lastChild;
  select.setAttribute("aria-label", "Theme");
  select.onchange = () => setTheme(select.value);
  return control;
}
function logout() {
  ask("Sign out of all sessions?", [], "Sign out", async () => {
    await send("/account/logout");
    signOut();
  });
}
function globalSearch() {
  const results = stack();
  const box = field("q", "Search by title, ISBN, barcode or member", "search");
  const input = box.lastChild;
  const d = modal("Search library", box, results);
  input.focus();
  const suggest = debounce(() =>
    render(results, async () => {
      const q = encodeURIComponent(input.value.trim());
      if (!q) return el("p", "muted", "Enter a title or name to start.");
      const [books, members] = await Promise.all(
        ["/books", "/members"].map((path) => apiRequest(path + "?limit=6&q=" + q))
      );
      return stack(
        ...books.map((b) => link(b.title + " · " + b.author, "books.html?id=" + b._id)),
        ...members.map((m) => link(m.name + " · " + m.memberId, "members.html?id=" + m._id)),
        !books.length && !members.length ? "No matches." : null
      );
    })
  );
  input.oninput = suggest;
  d.oncancel = () => input.blur();
}
function libraryLogo() {
  return settings.logo
    ? Object.assign(el("img", "cover"), { src: settings.logo, alt: "" })
    : icon("library");
}
function shell() {
  const links = [
        ["dashboard", "Dashboard", "layout-dashboard"],
        ["books", "Books", "book-open"],
        ["members", "Members", "users"],
        ["issue", "Issue & Return", "arrow-left-right"],
        ["seats", "Study centre", "armchair"],
        ...(me.role === "admin" ? [["finance", "Finance", "wallet"]] : []),
        ["fines", "Fines & Reports", "chart-column"],
      ];
  links.push(["settings", "Settings", "settings"]);
  if (!links.some(([id]) => page === id)) return go(links[0][0] + ".html");
  const profile = () => el("span", "avatar", me.username.slice(0, 2).toUpperCase());
  const side = el("aside", "sidebar");
  side.id = "sidebar";
  const nav = el("nav", "stack");
  nav.setAttribute("aria-label", "Main navigation");
  const shade = el("div", "shade");
  const toggle = iconButton("Toggle navigation", isMobile.matches ? "menu" : "panel-left", () => {
    if (isMobile.matches) drawer(!document.body.classList.contains("open"));
    else {
      document.body.classList.toggle("compact");
      localStorage.compact = document.body.classList.contains("compact");
      toggle.setAttribute("aria-expanded", String(localStorage.compact !== "true"));
    }
  });
  toggle.setAttribute("aria-controls", "sidebar");
  const close = iconButton("Close navigation", "x", () => drawer(false));
  close.classList.add("mobile");
  function drawer(open) {
    const wasOpen = document.body.classList.contains("open");
    document.body.classList.toggle("open", open);
    side.inert = isMobile.matches && !open;
    main.inert = open;
    header.inert = open;
    toggle.setAttribute(
      "aria-expanded",
      String(isMobile.matches ? open : !document.body.classList.contains("compact"))
    );
    if (open) close.focus();
    else if (wasOpen) toggle.focus();
  }
  document.body.classList.toggle("compact", localStorage.compact === "true");
  shade.onclick = () => drawer(false);
  isMobile.onchange = () => {
    toggle.replaceChildren(icon(isMobile.matches ? "menu" : "panel-left"));
    drawer(false);
  };
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && document.body.classList.contains("open")) drawer(false);
  });
  const brand = libraryLogo();
  side.append(el("div", "brand", brand, el("span", "", settings.name), close), nav);
  for (const [id, name, symbol] of links) {
    const a = link(el("span", "", name), id + ".html", "", symbol);
    a.title = name;
    a.setAttribute("aria-label", name);
    if (page === id) a.setAttribute("aria-current", "page");
    if (["settings", "finance"].includes(id)) a.classList.add("group");
    nav.append(a);
  }
  side.append(
    el(
      "div",
      "who",
      profile(),
      el("div", "identity", me.username, el("small", "", me.role)),
      iconButton("Sign out", "log-out", logout)
    )
  );
  const menu = el(
    "details",
    "profile",
    el("summary", "", profile(), icon("chevron-down")),
    el(
      "div",
      "popover stack",
      me.username + " · " + me.role,
      link("Settings", "settings.html"),
      button("Sign out", logout)
    )
  );
  document.addEventListener("click", (e) => {
    if (!menu.contains(e.target)) menu.open = false;
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && menu.open) {
      menu.open = false;
      menu.querySelector("summary").focus();
    }
  });
  const bell = iconButton("Notifications", "bell", () => showNotifications(bell));
  const searchButton = button(
    el("span", "", "Search library"),
    globalSearch,
    "ghost search",
    "search"
  );
  searchButton.setAttribute("aria-label", "Search library");
  const header = el(
    "header",
    "topbar",
    toggle,
    el("h1", "", links.find(([id]) => id === page)[1]),
    searchButton,
    el("time", "muted", shortDate(new Date())),
    bell,
    themeControl(),
    menu
  );
  document.body.prepend(side, shade, header);
  drawer(false);
  nav.addEventListener("click", (event) => {
    const anchor = event.target.closest("a");
    if (!anchor || event.defaultPrevented ||
        event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (anchor.href === location.href) {
      event.preventDefault();
      drawer(false);
    }
  });
  queueMicrotask(() => updateBell(bell));
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) location.reload();
  });
  return true;
}
async function updateBell(bell) {
  try {
    const { unread } = await apiRequest("/notifications?count=1");
    bell.querySelector("sup")?.remove();
    if (unread) bell.append(el("sup", "", unread));
    bell.setAttribute("aria-label", unread + " unread notifications");
  } catch {
    bell.title = "Notifications unavailable. Open to retry.";
  }
}
function showNotifications(bell) {
  const box = stack();
  modal("Notifications", box);
  function load(page = 1) {
    return render(box, async () => {
      const data = await apiRequest("/notifications?page=" + page);
      async function mark(id) {
        await send("/notifications/read", { id });
        await Promise.all([updateBell(bell), load(page)]);
      }
      return stack(
        button("Mark all as read", () => mark("all")),
        data.items.length ? "" : "No notifications yet.",
        ...data.items.map((n) =>
          el(
            "div",
            "line",
            stack(n.message, el("small", "muted", stamp(n.createdAt))),
            n.read ? "Read" : button("Mark read", () => mark(n._id), "ghost small")
          )
        ),
        pagination(data, load)
      );
    });
  }
  load();
}
function start(load, prepare) {
  if (!sessionStorage.token) return signOut();
  render(main, async () => {
    const account = apiRequest("/account");
    const prepared = prepare?.();
    prepared?.catch(() => {});
    me = await account;
    settings = me.settings;
    if (!$(".topbar") && !shell()) return el("p", "", "Redirecting…");
    return load(prepared);
  });
}
