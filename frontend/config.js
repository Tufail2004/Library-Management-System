const localHost =
  ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
window.API_BASE =
  window.API_BASE ||
  window.LIBRARY_API_URL ||
  (localHost ? "http://" + location.hostname + ":5000/api" : "https://library-management-system-ojbi.onrender.com/api");
function setTheme(mode) {
  const dark =
    mode === "dark" || (mode === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  localStorage.theme = mode;
}
setTheme(localStorage.theme || "system");
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () =>
  setTheme(localStorage.theme)
);
