// issue and return page, with QR scan
// CHANGE THIS ONE LINE when the backend is live on Render:
// put your Render URL here, e.g. "https://your-library-backend.onrender.com/api"
var API_BASE = window.API_BASE || "http://localhost:5000/api";

var allBooks = [];
var allMembers = [];
var activeIssues = [];
var scanMode = "issue";      // "issue" or "return"
var scannedBook = null;      // book found by a scan
var scannedMember = null;    // member found by a scan
var scanStream = null;       // camera stream, so we can stop it
var scanning = false;

async function loadIssuePage() {
  try {
    allBooks = await apiRequest("/books");
    allMembers = await apiRequest("/members");
    fillSelect("issueBookSelect", allBooks, function (b) {
      return b.availableCopies === 0 ? b.title + " (Out of Stock)" : b.title + " (" + b.availableCopies + " left)";
    }, function (b) { return b.availableCopies === 0; });
    fillSelect("issueMember", allMembers, function (m) { return m.name + " (" + m.memberId + ")"; });
    await loadActive();
    return "";
  } catch (error) {
    showMessage("issueMessage", error.message, true);
    return error.message;
  }
}

function fillSelect(id, list, labelFn, disabledFn) {
  var select = document.getElementById(id);
  select.innerHTML = "<option value=''>Select…</option>";
  list.forEach(function (item) {
    var option = document.createElement("option");
    option.value = item._id;
    option.textContent = labelFn(item);
    option.disabled = disabledFn ? disabledFn(item) : false;
    select.appendChild(option);
  });
}

async function loadActive() {
  var active = await apiRequest("/issues?status=active");
  var overdue = await apiRequest("/issues/overdue");
  activeIssues = active.concat(overdue);
  var body = document.getElementById("activeRows");
  body.innerHTML = "";
  if (!activeIssues.length) {
    body.innerHTML = "<tr><td colspan='6' style='color: var(--muted);'>No books out right now.</td></tr>";
    return;
  }
  activeIssues.forEach(function (i) {
    var row = document.createElement("tr");
    var status = i.status === "overdue" ? "Overdue (₹" + (i.fine || 0) + " fine)" : "Issued";
    row.innerHTML = "<td>" + i.bookTitle + "</td><td>" + i.memberName + "</td><td>" +
      shortDate(i.issueDate) + "</td><td>" + shortDate(i.dueDate) + "</td><td>" +
      "<span class='pill " + (i.status === "overdue" ? "overdue" : "ok") + "'>" + status + "</span></td>";
    var cell = document.createElement("td");
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "small gold";
    btn.textContent = "Return";
    btn.addEventListener("click", function () { returnBook(i._id); });
    cell.appendChild(btn);
    row.appendChild(cell);
    body.appendChild(row);
  });
}

// issue form
document.getElementById("issueForm").addEventListener("submit", function (event) {
  event.preventDefault();
  issueBook();
});

async function issueBook() {
  var button = document.getElementById("issueSubmit");
  var bookId = document.getElementById("issueBookSelect").value;
  var memberId = document.getElementById("issueMember").value;
  if (!bookId || !memberId) { showMessage("issueMessage", "Please pick a book and a member.", true); return; }
  button.disabled = true;
  showMessage("issueMessage", "Issuing...", false);
  try {
    await doIssue(bookId, memberId);
  } catch (error) {
    showMessage("issueMessage", error.message || "Could not issue this book.", true);
  } finally {
    button.disabled = false;
  }
}

// issue a book, used by the form and the scanner
async function doIssue(bookId, memberId) {
  try {
    var saved = await apiRequest("/issues", { method: "POST", body: JSON.stringify({ bookId: bookId, memberId: memberId }) });
    var refreshError = await loadIssuePage();
    var successText = "Issued: " + saved.bookTitle + " to " + saved.memberName + ". Due " + shortDate(saved.dueDate) + ".";
    if (refreshError) {
      showMessage("issueMessage", successText + " The list could not refresh: " + refreshError, true);
    } else {
      showMessage("issueMessage", successText, false);
    }
    return saved;
  } catch (error) {
    var message = error.message || "Could not issue this book.";
    if (message === "Failed to fetch") {
      message = "Cannot reach the backend. Check that it is running at http://localhost:5000 and try again.";
    }
    showMessage("issueMessage", message, true);
    return null;
  }
}

// return a book
async function returnBook(issueId) {
  try {
    var saved = await apiRequest("/issues/" + issueId + "/return", { method: "POST", body: JSON.stringify({}) });
    var text = "Returned: " + saved.bookTitle + ".";
    if (saved.fine > 0) text += " Fine to collect: ₹" + saved.fine + ".";
    showMessage("returnMessage", text);
    await loadIssuePage();
  } catch (error) {
    showMessage("returnMessage", error.message, true);
  }
}

// ---------- QR scanning ----------

function openScanner(mode) {
  scanMode = mode;
  scannedBook = null;
  scannedMember = null;
  document.getElementById("scanTitle").textContent = mode === "issue" ? "Scan to Issue" : "Scan to Return";
  document.getElementById("scanStep").textContent = "Step 1: scan the book QR code.";
  document.getElementById("scanMessage").textContent = "";
  document.getElementById("manualCode").value = "";
  openModal("scanModal");
  startCamera();
}

// camera scan
async function startCamera() {
  var video = document.getElementById("scanVideo");
  try {
    scanStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
    video.srcObject = scanStream;
    await video.play();
    scanning = true;
    scanFrame();
  } catch (error) {
    document.getElementById("scanMessage").textContent = "Camera not available here — type a code below, or use Demo scan.";
  }
}

function scanFrame() {
  if (!scanning) return;
  var video = document.getElementById("scanVideo");
  if (video.readyState === video.HAVE_ENOUGH_DATA) {
    var canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d").drawImage(video, 0, 0);
    var image = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
    var code = window.jsQR ? jsQR(image.data, image.width, image.height) : null;
    if (code && code.data) {
      handleScanned(code.data);
      return;
    }
  }
  requestAnimationFrame(scanFrame);
}

function stopCamera() {
  scanning = false;
  if (scanStream) {
    scanStream.getTracks().forEach(function (t) { t.stop(); });
    scanStream = null;
  }
}

function closeScanner() {
  stopCamera();
  closeModal("scanModal");
}

// type a code by hand
function useManualCode() {
  var code = document.getElementById("manualCode").value.trim();
  if (!code) { document.getElementById("scanMessage").textContent = "Please type a code first."; return; }
  handleScanned(code);
}

// demo scan, no camera needed
function demoScan() {
  var book = allBooks.find(function (b) { return b.availableCopies > 0; }) || allBooks[0];
  if (!book) { document.getElementById("scanMessage").textContent = "No books to demo with."; return; }
  if (scanMode === "return") {
    var out = activeIssues.find(function (i) { return i.book === book._id; }) || activeIssues[0];
    if (out) { handleScanned("LIBMS:BOOK:" + out.book + ":" + (out.bookIsbn || "")); return; }
  }
  if (!scannedBook) { handleScanned("LIBMS:BOOK:" + book._id + ":" + book.isbn); return; }
  var member = allMembers[0];
  if (member) handleScanned("LIBMS:MEMBER:" + member._id);
}

// what is this code?
function handleScanned(text) {
  var book = null;
  var member = null;
  if (text.indexOf("LIBMS:BOOK:") === 0) {
    var parts = text.split(":");
    book = allBooks.find(function (b) { return b._id === parts[2]; }) ||
      allBooks.find(function (b) { return b.isbn === parts[3]; });
  } else if (text.indexOf("LIBMS:MEMBER:") === 0) {
    member = allMembers.find(function (m) { return m._id === text.split(":")[2]; });
  } else {
    book = allBooks.find(function (b) { return b.isbn === text; });
    if (!book) member = allMembers.find(function (m) { return m.memberId === text; });
  }
  var msg = document.getElementById("scanMessage");

  if (scanMode === "return") {
    if (!book) { msg.textContent = "That code is not a book. Scan a book QR code."; return; }
    var issue = activeIssues.find(function (i) { return i.book === book._id; });
    if (!issue) { msg.textContent = "'" + book.title + "' is not out right now."; return; }
    stopCamera();
    closeModal("scanModal");
    showReturnConfirm(issue, book);
    return;
  }

  // first the book, then the member
  if (book) {
    scannedBook = book;
    document.getElementById("scanStep").textContent = "Book found: " + book.title + ". Step 2: scan the member QR card.";
    msg.textContent = "Book found: " + book.title;
    return;
  }
  if (member) {
    if (!scannedBook) { msg.textContent = "Scan the book first, then the member card."; return; }
    scannedMember = member;
    stopCamera();
    closeModal("scanModal");
    showIssueConfirm(scannedBook, scannedMember);
    return;
  }
  msg.textContent = "Code not recognised. Try again, or type it by hand.";
}

function showIssueConfirm(book, member) {
  var due = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
  document.getElementById("confirmTitle").textContent = "Confirm issue";
  document.getElementById("confirmText").textContent =
    "Issue '" + book.title + "' to " + member.name + " (" + member.memberId + ")? Due " + shortDate(due) + ".";
  window._scanConfirm = function () { return doIssue(book._id, member._id); };
  openModal("confirmModal");
}

function showReturnConfirm(issue, book) {
  document.getElementById("confirmTitle").textContent = "Confirm return";
  document.getElementById("confirmText").textContent =
    "Return '" + book.title + "' from " + issue.memberName + "?" +
    (issue.fine > 0 ? " Fine to collect: ₹" + issue.fine + "." : " No fine.");
  window._scanConfirm = function () { return returnBook(issue._id); };
  openModal("confirmModal");
}

async function confirmScan() {
  closeModal("confirmModal");
  if (window._scanConfirm) await window._scanConfirm();
  window._scanConfirm = null;
}
