var API_BASE = window.API_BASE || window.LIBRARY_API_URL || "http://localhost:5000/api";

async function apiRequest(path, options) {
  options = options || {};
  options.headers = options.headers || {};
  options.headers["Content-Type"] = "application/json";
  var token = localStorage.getItem("token");
  if (token) options.headers["Authorization"] = "Bearer " + token;
  var response = await fetch(API_BASE + path, options);
  var data = await response.json().catch(function () { return {}; });
  if (!response.ok) throw new Error(data.message || "Request failed (" + response.status + ")");
  return data;
}

function showMessage(id, text, isError) {
  var node = document.getElementById(id);
  if (!node) return;
  node.textContent = text;
  node.className = "form-message " + (isError ? "error" : "ok");
}

async function register() {
  var username = document.getElementById("regUser").value.trim();
  var password = document.getElementById("regPass").value;
  var role = document.getElementById("regRole").value;
  if (!username || !password) { showMessage("registerMessage", "Please fill username and password.", true); return; }
  try {
    await apiRequest("/auth/register", {
      method: "POST",
      body: JSON.stringify({ username: username, password: password, role: role })
    });
    showMessage("registerMessage", "Account created. Please login now.");
    setTimeout(function () { window.location.href = "login.html"; }, 1200);
  } catch (error) {
    showMessage("registerMessage", error.message, true);
  }
}

async function login() {
  var username = document.getElementById("username").value.trim();
  var password = document.getElementById("password").value;
  var role = document.getElementById("role").value;
  try {
    var result = await apiRequest("/auth/login", {
      method: "POST",
      body: JSON.stringify({ username: username, password: password, role: role })
    });
    localStorage.setItem("loggedIn", "true");
    localStorage.setItem("token", result.token);
    localStorage.setItem("username", result.user.username);
    localStorage.setItem("role", result.user.role);
    window.location.href = "dashboard.html";
  } catch (error) {
    showMessage("loginMessage", error.message, true);
  }
}

function logout() {
  ["loggedIn", "token", "username", "role"].forEach(function (key) {
    localStorage.removeItem(key);
  });
  window.location.href = "login.html";
}

function protectPage(requiredRole) {
  var loggedIn = localStorage.getItem("loggedIn") === "true" && Boolean(localStorage.getItem("token"));
  if (!loggedIn) { window.location.href = "login.html"; return false; }
  if (requiredRole && localStorage.getItem("role") !== requiredRole) {
    alert("This page is for " + requiredRole + " only.");
    window.location.href = "dashboard.html";
    return false;
  }
  var who = document.getElementById("whoBox");
  if (who) who.textContent = "Logged in as " + localStorage.getItem("username") + " (" + localStorage.getItem("role") + ")";
  return true;
}

function go(url) { window.location.href = url; }

function openModal(id) { document.getElementById(id).classList.add("open"); }
function closeModal(id) { document.getElementById(id).classList.remove("open"); }
function shortDate(value) {
  if (!value) return "";
  return new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}
