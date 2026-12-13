// members page
// CHANGE THIS ONE LINE when the backend is live on Render:
// put your Render URL here, e.g. "https://your-library-backend.onrender.com/api"
var API_BASE = window.API_BASE || "http://localhost:5000/api";

var allMembers = [];
var currentMember = null;

async function loadMembers() {
  try {
    allMembers = await apiRequest("/members");
    renderMembers(allMembers);
  } catch (error) {
    showMessage("memberMessage", error.message, true);
  }
}

function renderMembers(list) {
  var body = document.getElementById("membersRows");
  body.innerHTML = "";
  if (!list.length) {
    body.innerHTML = "<tr><td colspan='6' style='color: var(--muted);'>No members yet.</td></tr>";
    return;
  }
  list.forEach(function (member) {
    var row = document.createElement("tr");
    row.innerHTML = "<td>" + member.name + "</td><td>" + member.memberId + "</td><td>" +
      (member.email || "") + "</td><td>" + (member.phone || "") + "</td><td>" + shortDate(member.joinedDate) + "</td>";
    var cell = document.createElement("td");
    var viewBtn = document.createElement("button");
    viewBtn.type = "button";
    viewBtn.className = "small ghost";
    viewBtn.textContent = "View";
    viewBtn.addEventListener("click", function () { openMember(member); });
    cell.appendChild(viewBtn);
    var editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "small ghost";
    editBtn.textContent = "Edit";
    editBtn.addEventListener("click", function () { openEdit(member); });
    cell.appendChild(editBtn);
    var removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "small danger";
    removeBtn.textContent = "Remove";
    removeBtn.addEventListener("click", function () { removeMember(member); });
    cell.appendChild(removeBtn);
    row.appendChild(cell);
    body.appendChild(row);
  });
}

async function addMember() {
  var member = {
    name: document.getElementById("name").value.trim(),
    memberId: document.getElementById("memberId").value.trim(),
    email: document.getElementById("email").value.trim(),
    phone: document.getElementById("phone").value.trim()
  };
  try {
    var saved = await apiRequest("/members", { method: "POST", body: JSON.stringify(member) });
    allMembers.push(saved);
    renderMembers(allMembers);
    showMessage("memberMessage", "Member added: " + saved.name + " (" + saved.memberId + ")");
    document.getElementById("name").value = "";
    document.getElementById("memberId").value = "";
    document.getElementById("email").value = "";
    document.getElementById("phone").value = "";
  } catch (error) {
    showMessage("memberMessage", error.message, true);
  }
}

async function removeMember(member) {
  if (!confirm("Remove member '" + member.name + "'? This only works when they have no books out.")) return;
  try {
    await apiRequest("/members/" + member._id, { method: "DELETE" });
    allMembers = allMembers.filter(function (m) { return m._id !== member._id; });
    renderMembers(allMembers);
    showMessage("memberMessage", "Member removed.");
  } catch (error) {
    showMessage("memberMessage", error.message, true);
  }
}

function removeFromModal() {
  closeModal("memberModal");
  removeMember(currentMember);
}

// member details popup
async function openMember(member) {
  currentMember = member;
  document.getElementById("modalName").textContent = member.name;
  document.getElementById("modalMeta").textContent = member.memberId + " • " + (member.email || "no email") + " • Joined " + shortDate(member.joinedDate);
  var payload = "LIBMS:MEMBER:" + member._id;
  document.getElementById("memberQrText").textContent = payload;
  var qrBox = document.getElementById("memberQr");
  qrBox.innerHTML = "";
  if (window.QRCode) {
    new QRCode(qrBox, { text: payload, width: 160, height: 160 });
  } else {
    qrBox.textContent = "QR code needs internet (qrcode library did not load).";
  }
  openModal("memberModal");
  try {
    var detail = await apiRequest("/members/" + member._id);
    var box = document.getElementById("modalIssued");
    box.innerHTML = "";
    if (!detail.issuedBooks.length) {
      box.innerHTML = "<p style='color: var(--muted);'>None issued right now.</p>";
    }
    detail.issuedBooks.forEach(function (i) {
      var p = document.createElement("p");
      p.textContent = i.bookTitle + " — due " + shortDate(i.dueDate) +
        (i.status === "overdue" ? " (Overdue, ₹" + (i.fine || 0) + " fine)" : "");
      box.appendChild(p);
    });
    document.getElementById("modalFines").textContent = "Total fines pending: ₹" + (detail.totalFinePending || 0);
  } catch (error) {
    document.getElementById("modalIssued").innerHTML = "<p style='color: var(--red);'>" + error.message + "</p>";
  }
}

function editFromModal() {
  closeModal("memberModal");
  openEdit(currentMember);
}

function openEdit(member) {
  currentMember = member;
  document.getElementById("editName").value = member.name;
  document.getElementById("editEmail").value = member.email || "";
  document.getElementById("editPhone").value = member.phone || "";
  openModal("editModal");
}

async function saveEdit() {
  var update = {
    name: document.getElementById("editName").value.trim(),
    email: document.getElementById("editEmail").value.trim(),
    phone: document.getElementById("editPhone").value.trim()
  };
  try {
    var saved = await apiRequest("/members/" + currentMember._id, { method: "PUT", body: JSON.stringify(update) });
    allMembers = allMembers.map(function (m) { return m._id === saved._id ? saved : m; });
    renderMembers(allMembers);
    closeModal("editModal");
    showMessage("memberMessage", "Member updated.");
  } catch (error) {
    showMessage("memberMessage", error.message, true);
  }
}
