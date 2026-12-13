// dashboard page
// CHANGE THIS ONE LINE when the backend is live on Render:
// put your Render URL here, e.g. "https://your-library-backend.onrender.com/api"
var API_BASE = window.API_BASE || "http://localhost:5000/api";

async function loadDashboard() {
  try {
    var stock = await apiRequest("/books/stock");
    var active = await apiRequest("/issues?status=active");
    var overdue = await apiRequest("/issues/overdue");
    var issues = active.concat(overdue);

    document.getElementById("totalBooks").textContent = stock.totalBooks;
    document.getElementById("totalCopies").textContent = stock.totalCopies;
    document.getElementById("issuedNow").textContent = stock.copiesOut;
    document.getElementById("copiesAvailable").textContent = stock.copiesAvailable;
    document.getElementById("outOfStockBooks").textContent = stock.outOfStockBooks;
    document.getElementById("overdueCount").textContent = overdue.length;
    document.getElementById("overdueSub").textContent =
      overdue.length ? "₹" + overdue.reduce(function (sum, i) { return sum + (i.fine || 0); }, 0) + " fines pending" : "";

    renderAttention(stock.books, overdue, issues);
    renderRecent(issues);

    var seatSummary = await apiRequest("/seats/summary");
    document.getElementById("seatTotalAdmissions").textContent = seatSummary.totalAdmissions;
    document.getElementById("seatBookedNow").textContent = seatSummary.chairsBookedNow;
    document.getElementById("seatFreeNow").textContent = seatSummary.chairsFreeNow;
    document.getElementById("seatSittingNow").textContent = seatSummary.sittingNow;
    document.getElementById("seatIncome").textContent = "Rs." + seatSummary.thisMonthIncome;
    document.getElementById("seatPending").textContent = "Rs." + seatSummary.pendingTotal;
    renderSeatExpiring(seatSummary.expiringSoon);
  } catch (error) {
    showMessage("dashMessage", error.message, true);
  }
}

function renderSeatExpiring(bookings) {
  var box = document.getElementById("seatExpiring");
  box.innerHTML = "";
  if (!bookings.length) {
    box.innerHTML = "<p style='color: var(--muted);'>No admissions are expiring in the next 3 days.</p>";
    return;
  }
  bookings.forEach(function (booking) {
    var line = document.createElement("p");
    line.textContent = booking.memberName + " · Chair " + booking.chairNo + " · ends " + shortDate(booking.endDate);
    box.appendChild(line);
  });
}

// overdue first, then due today
function renderAttention(books, overdue, issues) {
  var box = document.getElementById("attentionList");
  box.innerHTML = "";
  var today = new Date().toISOString().slice(0, 10);
  var dueToday = issues.filter(function (i) {
    return i.dueDate && i.dueDate.slice(0, 10) === today && i.status !== "overdue";
  });

  var stockNeedsHelp = books.filter(function (book) { return book.availableCopies <= 2; });
  if (!overdue.length && !dueToday.length && !stockNeedsHelp.length) {
    box.innerHTML = "<p style='color: var(--muted);'>Nothing needs attention today. Good job!</p>";
    return;
  }
  stockNeedsHelp.forEach(function (book) {
    var status = book.availableCopies === 0 ? "Out of stock" : "Low stock (" + book.availableCopies + " left)";
    var filter = book.availableCopies === 0 ? "out" : "low";
    box.appendChild(attentionButton(status + ": " + book.title, "books.html?stock=" + filter));
  });
  overdue.forEach(function (i) {
    box.appendChild(attentionButton("Overdue: " + i.bookTitle + " — " + i.memberName + " (₹" + (i.fine || 0) + " fine)", "issue.html"));
  });
  dueToday.forEach(function (i) {
    box.appendChild(attentionButton("Due today: " + i.bookTitle + " — " + i.memberName, "issue.html"));
  });
}

function attentionButton(text, url) {
  var btn = document.createElement("button");
  btn.type = "button";
  btn.className = "attention-item";
  btn.textContent = text;
  btn.addEventListener("click", function () { window.location.href = url; });
  return btn;
}

// newest 8 issues
function renderRecent(issues) {
  var body = document.getElementById("recentRows");
  body.innerHTML = "";
  issues.slice(0, 8).forEach(function (i) {
    var row = document.createElement("tr");
    var status = i.status === "overdue" ? "Overdue" : "Issued";
    row.innerHTML = "<td>" + i.bookTitle + "</td><td>" + i.memberName + "</td><td>" +
      shortDate(i.issueDate) + "</td><td>" + shortDate(i.dueDate) + "</td><td>" +
      "<span class='pill " + (status === "Overdue" ? "overdue" : "ok") + "'>" + status + "</span></td>";
    body.appendChild(row);
  });
  if (!issues.length) body.innerHTML = "<tr><td colspan='5' style='color: var(--muted);'>No books issued right now.</td></tr>";
}
