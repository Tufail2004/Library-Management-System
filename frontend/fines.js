// fines and reports page
// CHANGE THIS ONE LINE when the backend is live on Render:
// put your Render URL here, e.g. "https://your-library-backend.onrender.com/api"
var API_BASE = window.API_BASE || "http://localhost:5000/api";

async function loadFines() {
  try {
    var fines = await apiRequest("/issues/fines");
    var reports = await apiRequest("/issues/reports");

    document.getElementById("fineCollected").textContent = "₹" + fines.collected;
    document.getElementById("finePending").textContent = "₹" + fines.pending;
    document.getElementById("fineReturns").textContent = fines.returnsDone;
    document.getElementById("overdueNow").textContent = fines.overdueCount;

    var body = document.getElementById("fineRows");
    body.innerHTML = "";
    if (!fines.list.length) {
      body.innerHTML = "<tr><td colspan='6' style='color: var(--muted);'>No fines right now.</td></tr>";
    }
    fines.list.forEach(function (f) {
      var row = document.createElement("tr");
      row.innerHTML = "<td>" + f.memberName + "</td><td>" + f.bookTitle + "</td><td>" + shortDate(f.dueDate) +
        "</td><td>" + f.daysLate + "</td><td>₹" + f.fine + "</td><td>" +
        "<span class='pill " + (f.status === "returned" ? "ok" : "overdue") + "'>" +
        (f.status === "returned" ? "Collected" : "Pending") + "</span></td>";
      body.appendChild(row);
    });

    renderRanking("topBooks", reports.mostIssued, function (r) { return r.bookTitle + " — issued " + r.count + " times"; });
    renderRanking("topReaders", reports.topReaders, function (r) { return r.memberName + " (" + r.memberId + ") — " + r.count + " books"; });
  } catch (error) {
    showMessage("fineMessage", error.message, true);
  }
}

function renderRanking(id, list, labelFn) {
  var box = document.getElementById(id);
  box.innerHTML = "";
  if (!list.length) {
    box.innerHTML = "<p style='color: var(--muted);'>Not enough data yet.</p>";
    return;
  }
  var ol = document.createElement("ol");
  list.slice(0, 5).forEach(function (item) {
    var li = document.createElement("li");
    li.textContent = labelFn(item);
    ol.appendChild(li);
  });
  box.appendChild(ol);
}
