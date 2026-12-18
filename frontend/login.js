const registration = location.pathname.includes("register");
const password = field("password", "Password", "password", "", true);
const toggle = button(
  "Show password",
  () => {
    const input = password.lastChild;
    input.type = input.type === "password" ? "text" : "password";
    toggle.textContent = input.type === "password" ? "Show password" : "Hide password";
  },
  "ghost small"
);
const fields = [
  field("username", "Username", "text", "", true),
  password,
  toggle,
  field("role", "Role", [["admin", "Admin"], ["librarian", "Librarian"]], "admin", true),
];
password.lastChild.autocomplete = registration ? "new-password" : "current-password";
fields[0].lastChild.autocomplete = "username";
if (registration) {
  password.lastChild.minLength = 5;
  fields.push(el("small", "muted", "Use at least 5 characters and at most 72 UTF-8 bytes."));
}
const authForm = form(fields, registration ? "Create account" : "Sign in", async (data) => {
  if (registration) {
    await send("/auth/register", data);
    go("login.html?registered=1");
  } else {
    const result = await send("/auth/login", data);
    sessionStorage.token = result.token;
    go("dashboard.html");
  }
});
$(".login-box").append(
  el("div", "brand", icon("library"), "Library Management System"),
  el("h1", "", registration ? "Create account" : "Welcome back"),
  authForm,
  registration
    ? link("Back to sign in", "login.html")
    : link("Create account", "register.html")
);
if (params.has("registered")) toast("Account created. Please sign in.");
