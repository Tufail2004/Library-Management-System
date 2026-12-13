var API_BASE = window.API_BASE || window.LIBRARY_API_URL || "http://localhost:5000/api";

var seatMembers = [];
var seatBookings = [];
var mapData = null;
var waitingEntries = [];
var selectedChair = null;
var currentBooking = null;
var currentWaitingId = null;
var planPrices = { "4hour": 500, "8hour": 800, trial: 50 };
var planHours = { "4hour": 4, "8hour": 8, trial: 4 };

async function loadSeatPage() {
  try {
    setDefaultDates();
    await loadMembers();
    updatePlanPreview();
    await Promise.all([loadMap(), loadAdmissions(), loadWaiting(), loadSitting(), loadReports()]);
  } catch (error) {
    showMessage("seatMessage", error.message, true);
  }
}

function setDefaultDates() {
  var today = new Date();
  var value = today.getFullYear() + "-" + String(today.getMonth() + 1).padStart(2, "0") + "-" + String(today.getDate()).padStart(2, "0");
  if (!document.getElementById("startDate").value) document.getElementById("startDate").value = value;
  if (!document.getElementById("mapDate").value) document.getElementById("mapDate").value = value;
}

async function loadMembers() {
  seatMembers = await apiRequest("/members");
  var select = document.getElementById("memberSelect");
  select.innerHTML = "<option value=''>Choose member or enter a new member</option>";
  seatMembers.forEach(function (member) {
    var option = document.createElement("option");
    option.value = member._id;
    option.textContent = member.name + " (" + member.memberId + ")";
    select.appendChild(option);
  });
}

function dateValue(date) {
  return date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0") + "-" + String(date.getDate()).padStart(2, "0");
}

function planEndDate() {
  var start = new Date(document.getElementById("startDate").value + "T12:00:00");
  if (isNaN(start.getTime())) return "";
  if (document.getElementById("planType").value !== "trial") {
    var day = start.getDate();
    start.setDate(1);
    start.setMonth(start.getMonth() + 1);
    var lastDay = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate();
    start.setDate(Math.min(day, lastDay));
  }
  return dateValue(start);
}

function formatDate(value) {
  if (!value) return "";
  return new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

function daysBetween(end, start) {
  var endDate = new Date(String(end).slice(0, 10) + "T00:00:00.000Z");
  var startDate = new Date(String(start).slice(0, 10) + "T00:00:00.000Z");
  return Math.round((endDate - startDate) / 86400000);
}

function localToday() {
  var now = new Date();
  return dateValue(now);
}

function showTime(value) {
  if (!value) return "";
  var pieces = value.split(":");
  var hour = Number(pieces[0]);
  return (hour % 12 || 12) + (pieces[1] === "00" ? "" : ":" + pieces[1]) + " " + (hour >= 12 ? "PM" : "AM");
}

function getEndTime(start, hours) {
  if (!start) return "";
  var pieces = start.split(":");
  var value = (Number(pieces[0]) * 60 + Number(pieces[1]) + hours * 60) % 1440;
  return String(Math.floor(value / 60)).padStart(2, "0") + ":" + String(value % 60).padStart(2, "0");
}

function updatePlanPreview() {
  var plan = document.getElementById("planType").value;
  var start = document.getElementById("startTime").value;
  var end = getEndTime(start, planHours[plan]);
  var locker = document.getElementById("lockerCheck").checked ? 100 : 0;
  var price = planPrices[plan] + locker;
  document.getElementById("timePreview").textContent = showTime(start) + " to " + showTime(end);
  document.getElementById("endDatePreview").textContent = formatDate(planEndDate());
  document.getElementById("pricePreview").textContent = "Rs." + price;
  document.getElementById("amountPaid").value = document.getElementById("paymentStatus").value === "paid" ? price : 0;
  document.getElementById("lockerNo").disabled = !document.getElementById("lockerCheck").checked;
  refreshAvailableChairs();
}

async function refreshAvailableChairs() {
  var select = document.getElementById("chairSelect");
  try {
    var query = "?planType=" + encodeURIComponent(document.getElementById("planType").value) +
      "&startTime=" + encodeURIComponent(document.getElementById("startTime").value) +
      "&startDate=" + encodeURIComponent(document.getElementById("startDate").value);
    var result = await apiRequest("/seats/available" + query);
    var oldValue = select.value;
    select.innerHTML = "";
    if (!result.freeChairs.length) {
      select.innerHTML = "<option value=''>No chairs free for this time</option>";
      return;
    }
    select.innerHTML = "<option value=''>Choose free chair</option>";
    result.freeChairs.forEach(function (chair) {
      var option = document.createElement("option");
      option.value = chair;
      option.textContent = "Chair " + chair;
      select.appendChild(option);
    });
    if (result.freeChairs.indexOf(Number(oldValue)) !== -1) select.value = oldValue;
  } catch (error) {
    select.innerHTML = "<option value=''>Could not load free chairs</option>";
  }
}

async function loadMap() {
  var date = document.getElementById("mapDate").value;
  var time = document.getElementById("mapTime").value;
  mapData = await apiRequest("/seats/map?date=" + encodeURIComponent(date) + "&time=" + encodeURIComponent(time));
  document.getElementById("chairTotal").textContent = mapData.totalChairs;
  document.getElementById("chairBooked").textContent = mapData.bookedNow;
  document.getElementById("chairFree").textContent = mapData.freeNow;
  document.getElementById("chairSitting").textContent = mapData.sittingNow;
  renderSeatMap();
  if (mapData.notices && mapData.notices.length) showMessage("seatMessage", mapData.notices.join(" "));
}

function renderSeatMap() {
  var grid = document.getElementById("seatGrid");
  grid.innerHTML = "";
  mapData.chairs.forEach(function (chair) {
    var button = document.createElement("button");
    button.type = "button";
    button.className = "seat-chair " + (chair.status === "free" ? "free" : (chair.status === "expiring" ? "expiring" : "booked"));
    if (chair.present.length) button.classList.add("present");
    button.textContent = chair.chairNo;
    button.title = chair.booking ? chair.booking.memberName + " — " + showTime(chair.booking.startTime) + " to " + showTime(chair.booking.endTime) : "Chair " + chair.chairNo + " is free";
    button.addEventListener("click", function () { showChair(chair); });
    grid.appendChild(button);
  });
}

function showChair(chair) {
  selectedChair = chair;
  currentBooking = chair.booking;
  document.getElementById("chairTitle").textContent = "Chair " + chair.chairNo;
  document.getElementById("chairHistory").textContent = "";
  var info = document.getElementById("chairDetails");
  if (!chair.booking) {
    info.textContent = "This chair is free at the selected time. Choose it in the admission form to book.";
  } else {
    var booking = chair.booking;
    var days = Math.max(0, daysBetween(booking.endDate, document.getElementById("mapDate").value));
    info.textContent = booking.memberName + " (" + booking.memberId + ") · " + booking.planType + " · " +
      showTime(booking.startTime) + " to " + showTime(booking.endTime) + " · " + formatDate(booking.startDate) +
      " to " + formatDate(booking.endDate) + " · " + days + " days left · " + booking.paymentStatus +
      (booking.lockerNo ? " · Locker " + booking.lockerNo : "") +
      (booking.status === "paused" ? " · Paused till " + formatDate(new Date(new Date(booking.pauseStart).getTime() + booking.pauseDays * 86400000)) : "") +
      (chair.present.length ? " · Student present now" : "");
  }
  document.getElementById("chairRenew").disabled = !chair.booking;
  document.getElementById("chairCancel").disabled = !chair.booking;
  document.getElementById("chairPresence").disabled = !chair.booking;
  document.getElementById("chairPrint").disabled = !chair.booking;
  document.getElementById("chairBookBtn").disabled = Boolean(chair.booking);
  document.getElementById("chairRenew").onclick = function () { renewBooking(chair.booking); };
  document.getElementById("chairCancel").onclick = function () { cancelBooking(chair.booking); };
  document.getElementById("chairPresence").onclick = function () { togglePresence(chair.booking); };
  document.getElementById("chairPrint").onclick = function () { printId(chair.booking); };
  openModal("chairModal");
  if (chair.booking) {
    loadHistory(chair.booking.memberId).then(function (history) {
      document.getElementById("chairHistory").textContent = "Entry history:\n" + history;
    });
  }
}

function bookSelectedChair() {
  if (!selectedChair) return;
  document.getElementById("chairSelect").value = String(selectedChair.chairNo);
  closeModal("chairModal");
  document.getElementById("admissionFormCard").scrollIntoView({ behavior: "smooth" });
}

async function saveAdmission() {
  var member = document.getElementById("memberSelect").value;
  var name = document.getElementById("memberName").value.trim();
  var locker = document.getElementById("lockerCheck").checked;
  if (locker && !document.getElementById("lockerNo").value.trim()) {
    showMessage("admissionMessage", "Enter the locker number.", true);
    return;
  }
  if (!member && name && !document.getElementById("memberPhone").value.trim()) {
    showMessage("admissionMessage", "Enter the new member's phone number.", true);
    return;
  }
  var payload = {
    member: member,
    newMember: name && !member ? { name: name, phone: document.getElementById("memberPhone").value.trim() } : null,
    planType: document.getElementById("planType").value,
    chairNo: Number(document.getElementById("chairSelect").value),
    startTime: document.getElementById("startTime").value,
    startDate: document.getElementById("startDate").value,
    lockerNo: locker ? document.getElementById("lockerNo").value.trim() : "",
    amountPaid: Number(document.getElementById("amountPaid").value || 0),
    paymentStatus: document.getElementById("paymentStatus").value,
    paymentMethod: document.getElementById("paymentMethod").value
  };
  try {
    var saved = await apiRequest("/seats/bookings", { method: "POST", body: JSON.stringify(payload) });
    var text = "Admission saved for " + saved.memberName + ". Chair " + saved.chairNo + ", total Rs." + (saved.price + saved.lockerPrice) + ".";
    showMessage("admissionMessage", text, false);
    showReceipt(saved);
    if (currentWaitingId) {
      await apiRequest("/seats/waiting/" + currentWaitingId, { method: "DELETE" });
      currentWaitingId = null;
    }
    document.getElementById("memberName").value = "";
    document.getElementById("memberPhone").value = "";
    await loadMembers();
    await refreshAll();
  } catch (error) {
    var message = error.message;
    if (error.freeChairs) message += " Free chairs: " + error.freeChairs.join(", ");
    showMessage("admissionMessage", message, true);
  }
}

async function refreshAll() {
  await Promise.all([loadMap(), loadAdmissions(), loadWaiting(), loadSitting(), loadReports()]);
}

async function loadAdmissions() {
  var filter = document.getElementById("admissionFilter").value;
  seatBookings = await apiRequest("/seats/bookings?filter=" + encodeURIComponent(filter));
  renderAdmissions();
}

function renderAdmissions() {
  var body = document.getElementById("admissionRows");
  if (!body) return;
  var query = document.getElementById("admissionSearch").value.trim().toLowerCase();
  var list = seatBookings.filter(function (booking) {
    return (booking.memberName + " " + booking.memberId + " " + booking.chairNo).toLowerCase().indexOf(query) !== -1;
  });
  body.innerHTML = "";
  if (!list.length) {
    body.innerHTML = "<tr><td colspan='8'>No admissions found.</td></tr>";
    return;
  }
  list.forEach(function (booking) {
    var row = document.createElement("tr");
    var days = daysBetween(booking.endDate, localToday());
    var range = showTime(booking.startTime) + " to " + showTime(booking.endTime);
    row.innerHTML = "<td>" + booking.memberName + "<br><small>" + booking.memberId + "</small></td><td>" +
      booking.chairNo + "</td><td>" + booking.planType + "</td><td>" + range + "</td><td>" +
      formatDate(booking.endDate) + "</td><td>" + Math.max(0, days) + "</td><td>" + booking.paymentStatus +
      (booking.status === "paused" ? " · Paused till " + formatDate(new Date(new Date(booking.pauseStart).getTime() + booking.pauseDays * 86400000)) : "") + "</td>";
    var actions = document.createElement("td");
    addAction(actions, "Renew", function () { renewBooking(booking); });
    if (booking.status === "paused") addAction(actions, "Resume", function () { resumeBooking(booking); });
    else if (booking.status === "active") addAction(actions, "Pause", function () { pauseBooking(booking); });
    if (booking.status === "active") addAction(actions, "Change", function () { changeBooking(booking); });
    if (["active", "paused"].indexOf(booking.status) !== -1) {
      addAction(actions, "Cancel", function () { cancelBooking(booking); }, "danger");
      addAction(actions, "Present / left", function () { togglePresence(booking); });
    }
    if (booking.paymentStatus === "pending") addAction(actions, "Record payment", function () { recordPayment(booking); });
    addAction(actions, "Receipt", function () { printReceipt(booking); });
    addAction(actions, "ID card", function () { printId(booking); });
    addAction(actions, "Copy reminder", function () { copyReminder(booking); });
    row.appendChild(actions);
    body.appendChild(row);
  });
}

async function recordPayment(booking) {
  var due = Math.max(0, booking.price + booking.lockerPrice - booking.amountPaid);
  var amount = Number(prompt("Amount received (Rs.)", due));
  if (!amount) return;
  var method = prompt("Payment method: cash, UPI, or card", "cash");
  if (method === null) return;
  try {
    await apiRequest("/seats/bookings/" + booking._id + "/payment", {
      method: "POST",
      body: JSON.stringify({ amount: amount, paymentMethod: method })
    });
    showMessage("seatMessage", "Payment recorded.");
    await refreshAll();
  } catch (error) { showMessage("seatMessage", error.message, true); }
}

function addAction(cell, label, run, style) {
  var button = document.createElement("button");
  button.type = "button";
  button.className = "small " + (style || "ghost");
  button.textContent = label;
  button.addEventListener("click", run);
  cell.appendChild(button);
}

async function renewBooking(booking) {
  if (!booking || !confirm("Renew admission for " + booking.memberName + "?")) return;
  try {
    await apiRequest("/seats/bookings/" + booking._id + "/renew", { method: "POST", body: JSON.stringify({}) });
    showMessage("seatMessage", "Admission renewed for one month.");
    await refreshAll();
  } catch (error) { showMessage("seatMessage", error.message, true); }
}

async function pauseBooking(booking) {
  var days = Number(prompt("How many leave days?", "10"));
  if (!days) return;
  try {
    await apiRequest("/seats/bookings/" + booking._id + "/pause", { method: "POST", body: JSON.stringify({ days: days }) });
    showMessage("seatMessage", "Admission paused. Its end date has been extended by " + days + " days.");
    await refreshAll();
  } catch (error) { showMessage("seatMessage", error.message, true); }
}

async function resumeBooking(booking) {
  try {
    await apiRequest("/seats/bookings/" + booking._id + "/resume", { method: "POST", body: JSON.stringify({}) });
    showMessage("seatMessage", "Admission resumed.");
    await refreshAll();
  } catch (error) { showMessage("seatMessage", error.message, true); }
}

async function changeBooking(booking) {
  var chairNo = prompt("New chair number", booking.chairNo);
  if (chairNo === null) return;
  var startTime = prompt("New daily start time (24-hour, HH:MM)", booking.startTime);
  if (startTime === null) return;
  try {
    await apiRequest("/seats/bookings/" + booking._id, { method: "PUT", body: JSON.stringify({ chairNo: Number(chairNo), startTime: startTime }) });
    showMessage("seatMessage", "Admission time and chair changed.");
    await refreshAll();
  } catch (error) { showMessage("seatMessage", error.message, true); }
}

async function cancelBooking(booking) {
  if (!confirm("Cancel the seat booking for " + booking.memberName + "?")) return;
  try {
    var result = await apiRequest("/seats/bookings/" + booking._id + "/cancel", { method: "POST", body: JSON.stringify({}) });
    showMessage("seatMessage", result.waitingNotice || "Admission cancelled.");
    await refreshAll();
  } catch (error) { showMessage("seatMessage", error.message, true); }
}

async function togglePresence(booking) {
  if (!booking) return;
  try {
    var sitting = await apiRequest("/seats/sitting");
    var open = sitting.find(function (entry) { return entry.booking === booking._id || (entry.booking && entry.booking._id === booking._id); });
    if (open) {
      await apiRequest("/seats/entries/" + open._id + "/leave", { method: "POST", body: JSON.stringify({}) });
      showMessage("seatMessage", booking.memberName + " marked left.");
    } else {
      var result = await apiRequest("/seats/entries/start", { method: "POST", body: JSON.stringify({ bookingId: booking._id }) });
      showMessage("seatMessage", result.warning || booking.memberName + " marked present.", Boolean(result.warning));
    }
    await refreshAll();
  } catch (error) { showMessage("seatMessage", error.message, true); }
}

async function loadSitting() {
  var rows = await apiRequest("/seats/sitting");
  document.getElementById("sittingCount").textContent = rows.length;
  var body = document.getElementById("sittingRows");
  body.innerHTML = "";
  if (!rows.length) {
    body.innerHTML = "<tr><td colspan='4'>No students are marked present.</td></tr>";
    return;
  }
  rows.forEach(function (entry) {
    var row = document.createElement("tr");
    row.innerHTML = "<td>" + entry.memberName + (entry.outsideBookedTime ? " <span class='pill low-stock'>Outside booked time</span>" : "") +
      "</td><td>" + entry.chairNo + "</td><td>" + new Date(entry.entryTime).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }) + "</td>";
    var cell = document.createElement("td");
    addAction(cell, "Mark left", async function () {
      try {
        await apiRequest("/seats/entries/" + entry._id + "/leave", { method: "POST", body: JSON.stringify({}) });
        await refreshAll();
      } catch (error) { showMessage("seatMessage", error.message, true); }
    });
    row.appendChild(cell);
    body.appendChild(row);
  });
}

async function loadWaiting() {
  waitingEntries = await apiRequest("/seats/waiting");
  renderWaiting();
}

function renderWaiting() {
  var body = document.getElementById("waitingRows");
  var query = document.getElementById("waitSearch").value.trim().toLowerCase();
  var visible = waitingEntries.filter(function (item) {
    return (item.name + " " + item.phone + " " + item.planType).toLowerCase().indexOf(query) !== -1;
  });
  body.innerHTML = "";
  if (!visible.length) {
    body.innerHTML = "<tr><td colspan='6'>Waiting list is empty.</td></tr>";
    return;
  }
  visible.forEach(function (item) {
    var row = document.createElement("tr");
    row.innerHTML = "<td>" + item.name + "</td><td>" + item.phone + "</td><td>" + item.planType + "</td><td>" +
      showTime(item.wantedStartTime) + "</td><td>" + formatDate(item.addedDate) + "</td>";
    var cell = document.createElement("td");
    addAction(cell, "Give seat", function () { prefillWaiting(item); });
    addAction(cell, "Delete", async function () {
      try {
        await apiRequest("/seats/waiting/" + item._id, { method: "DELETE" });
        await loadWaiting();
      } catch (error) { showMessage("seatMessage", error.message, true); }
    }, "danger");
    row.appendChild(cell);
    body.appendChild(row);
  });
}

function prefillWaiting(item) {
  currentWaitingId = item._id;
  var member = seatMembers.find(function (person) {
    return person.name.toLowerCase() === item.name.toLowerCase() && (!item.phone || person.phone === item.phone);
  });
  document.getElementById("memberSelect").value = member ? member._id : "";
  document.getElementById("memberName").value = member ? "" : item.name;
  document.getElementById("memberPhone").value = member ? "" : item.phone;
  document.getElementById("planType").value = item.planType;
  document.getElementById("startTime").value = item.wantedStartTime;
  updatePlanPreview();
  document.getElementById("admissionFormCard").scrollIntoView({ behavior: "smooth" });
}

async function loadReports() {
  var report = await apiRequest("/seats/reports");
  document.getElementById("reportThisMonth").textContent = "Rs." + report.thisMonthIncome;
  document.getElementById("reportLastMonth").textContent = "Rs." + report.lastMonthIncome;
  document.getElementById("reportPending").textContent = "Rs." + report.pendingTotal;
  document.getElementById("reportLocker").textContent = "Rs." + report.lockerIncome;
  document.getElementById("planCounts").textContent = "4-hour: " + report.fourHourCount + " · 8-hour: " + report.eightHourCount + " · Trial today: " + report.trialToday;
  document.getElementById("busyTimes").textContent = report.busyTimes.map(function (item) {
    return showTime(item.time) + " — " + item.count + " seat hours";
  }).join(" | ");
}

async function loadHistory(memberId) {
  try {
    var history = await apiRequest("/seats/entries/" + encodeURIComponent(memberId));
    return history.map(function (item) {
      return formatDate(item.date) + " · in " + new Date(item.entryTime).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }) +
        (item.exitTime ? " · out " + new Date(item.exitTime).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }) : " · still present");
    }).join("\n") || "No entry history yet.";
  } catch (error) { return "Could not load entry history."; }
}

function showReceipt(booking) {
  var box = document.getElementById("receiptBox");
  box.hidden = false;
  box.textContent = "Receipt: " + booking.memberName + " (" + booking.memberId + "), Chair " + booking.chairNo +
    ", " + booking.planType + ", " + showTime(booking.startTime) + " to " + showTime(booking.endTime) +
    ", valid " + formatDate(booking.startDate) + " to " + formatDate(booking.endDate) + ", paid Rs." + booking.amountPaid;
  var button = document.createElement("button");
  button.type = "button";
  button.textContent = "Print receipt";
  button.addEventListener("click", function () { printReceipt(booking); });
  box.appendChild(button);
}

function printPage(title, content) {
  var win = window.open("", "_blank", "width=700,height=700");
  if (!win) { showMessage("seatMessage", "Allow pop-ups to print this document.", true); return; }
  win.document.write("<!DOCTYPE html><html><head><title>" + title + "</title><style>body{font-family:Arial,sans-serif;background:#f7f3eb;color:#1c3328;padding:28px}.paper{background:#fffefb;border:2px solid #c2a059;border-radius:14px;padding:24px;max-width:560px;margin:auto}.paper h1{color:#1c3328}.gold{color:#806328}.id-card{width:85mm;min-height:54mm;border:2px solid #c2a059;border-radius:10px;padding:12px;background:#1c3328;color:#f7f3eb}.id-card h1,.id-card h2{color:#d9c08a}.id-card p{margin:6px 0}</style></head><body><div class='paper'>" + content + "</div></body></html>");
  win.document.close();
  win.focus();
  win.print();
}

function printReceipt(booking) {
  printPage("Admission receipt", "<h1>LMS Library</h1><h2>Admission Receipt</h2><p>Student: " + booking.memberName + " (" + booking.memberId + ")</p><p>Chair: " + booking.chairNo + "</p><p>Plan: " + booking.planType + "</p><p>Daily time: " + showTime(booking.startTime) + " to " + showTime(booking.endTime) + "</p><p>Valid: " + formatDate(booking.startDate) + " to " + formatDate(booking.endDate) + "</p><p>Locker: " + (booking.lockerNo || "None") + "</p><p class='gold'>Amount paid: Rs." + booking.amountPaid + " · " + booking.paymentStatus + "</p>");
}

function printId(booking) {
  if (!booking) return;
  printPage("LMS Library ID", "<div class='id-card'><h1>LMS Library</h1><h2>Student Seat ID</h2><p>Student: " + booking.memberName + "</p><p>Member ID: " + booking.memberId + "</p><p>Chair: " + booking.chairNo + " · " + booking.planType + "</p><p>Daily time: " + showTime(booking.startTime) + " to " + showTime(booking.endTime) + "</p><p>Valid till: " + formatDate(booking.endDate) + "</p><p>Locker: " + (booking.lockerNo || "None") + "</p></div>");
}

function copyReminder(booking) {
  var message = "Hello " + booking.memberName + ", your library seat (Chair " + booking.chairNo + ", " +
    showTime(booking.startTime) + "-" + showTime(booking.endTime) + ") admission ends on " +
    formatDate(booking.endDate) + ". Please renew to keep your seat. Thank you!";
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(message).then(function () {
      showMessage("seatMessage", "Reminder copied.");
    }).catch(function () { copyOldWay(message); });
  } else {
    copyOldWay(message);
  }
}

function copyOldWay(text) {
  var input = document.createElement("textarea");
  input.value = text;
  input.style.position = "fixed";
  input.style.left = "-1000px";
  document.body.appendChild(input);
  input.select();
  var copied = document.execCommand("copy");
  input.remove();
  showMessage("seatMessage", copied ? "Reminder copied." : "Copy this reminder: " + text, !copied);
}

document.getElementById("planType").addEventListener("change", updatePlanPreview);
document.getElementById("startTime").addEventListener("change", updatePlanPreview);
document.getElementById("startDate").addEventListener("change", updatePlanPreview);
document.getElementById("lockerCheck").addEventListener("change", updatePlanPreview);
document.getElementById("paymentStatus").addEventListener("change", updatePlanPreview);
document.getElementById("mapTime").addEventListener("change", loadMap);
document.getElementById("mapDate").addEventListener("change", loadMap);
document.getElementById("waitingForm").addEventListener("submit", async function (event) {
  event.preventDefault();
  try {
    await apiRequest("/seats/waiting", { method: "POST", body: JSON.stringify({
      name: document.getElementById("waitName").value.trim(),
      phone: document.getElementById("waitPhone").value.trim(),
      planType: document.getElementById("waitPlan").value,
      wantedStartTime: document.getElementById("waitTime").value
    }) });
    document.getElementById("waitName").value = "";
    document.getElementById("waitPhone").value = "";
    await loadWaiting();
    showMessage("seatMessage", "Added to the waiting list.");
  } catch (error) { showMessage("seatMessage", error.message, true); }
});
