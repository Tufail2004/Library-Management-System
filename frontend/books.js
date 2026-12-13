var API_BASE = window.API_BASE || window.LIBRARY_API_URL || "http://localhost:5000/api";

var allBooks = [];
var currentBook = null;

async function loadBooks() {
  try {
    allBooks = await apiRequest("/books");
    var startFilter = new URLSearchParams(window.location.search).get("stock");
    if (["in", "low", "out"].indexOf(startFilter) !== -1) {
      document.getElementById("stockFilter").value = startFilter;
    }
    filterBooks();
  } catch (error) {
    showMessage("bookMessage", error.message, true);
  }
}

function filterBooks() {
  var search = document.getElementById("search").value.trim().toLowerCase();
  var status = document.getElementById("stockFilter").value;
  var list = allBooks.filter(function (book) {
    var found = (book.title + " " + book.author + " " + book.isbn).toLowerCase().indexOf(search) !== -1;
    var stock = book.availableCopies === 0 ? "out" : (book.availableCopies <= 2 ? "low" : "in");
    return found && (status === "all" || stock === status);
  });
  renderBooks(list);
}

function searchBooks() {
  filterBooks();
}

function renderBooks(list) {
  var body = document.getElementById("booksRows");
  body.innerHTML = "";
  if (!list.length) {
    body.innerHTML = "<tr><td colspan='7' style='color: var(--muted);'>No books found.</td></tr>";
    return;
  }

  list.forEach(function (book) {
    var out = book.totalCopies - book.availableCopies;
    var status = book.availableCopies === 0
      ? "<span class='pill out-stock'>Out of Stock</span>"
      : (book.availableCopies <= 2
        ? "<span class='pill low-stock'>Low Stock</span>"
        : "<span class='pill ok'>In Stock</span>");
    var row = document.createElement("tr");
    var dot = "<span style='display:inline-block;width:12px;height:12px;border-radius:50%;background:" +
      (book.coverColour || "#2E4A3B") + ";margin-right:6px;'></span>";
    row.innerHTML = "<td>" + dot + book.title + "</td><td>" + book.author + "</td><td>" + book.isbn +
      "</td><td>" + (book.category || "") + "</td><td>Total: " + book.totalCopies + " | Out: " + out +
      " | Available: " + book.availableCopies + "</td><td>" + status + "</td>";

    var cell = document.createElement("td");
    var viewBtn = document.createElement("button");
    viewBtn.type = "button";
    viewBtn.className = "small ghost";
    viewBtn.textContent = "View";
    viewBtn.addEventListener("click", function () { openBook(book); });
    cell.appendChild(viewBtn);

    var editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "small ghost";
    editBtn.textContent = "Edit";
    editBtn.addEventListener("click", function () { openEdit(book); });
    cell.appendChild(editBtn);

    var delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "small danger";
    delBtn.textContent = "Delete";
    delBtn.addEventListener("click", function () { deleteBook(book); });
    cell.appendChild(delBtn);
    row.appendChild(cell);
    body.appendChild(row);
  });
}

async function addBook() {
  var book = {
    title: document.getElementById("title").value.trim(),
    author: document.getElementById("author").value.trim(),
    isbn: document.getElementById("isbn").value.trim(),
    category: document.getElementById("category").value.trim(),
    totalCopies: Number(document.getElementById("totalCopies").value),
    coverColour: document.getElementById("coverColour").value
  };
  try {
    var saved = await apiRequest("/books", { method: "POST", body: JSON.stringify(book) });
    allBooks.push(saved);
    filterBooks();
    showMessage("bookMessage", "Book added: " + saved.title);
    document.getElementById("title").value = "";
    document.getElementById("author").value = "";
    document.getElementById("isbn").value = "";
    document.getElementById("category").value = "";
  } catch (error) {
    showMessage("bookMessage", error.message, true);
  }
}

async function deleteBook(book) {
  if (!confirm("Delete '" + book.title + "'?")) return;
  try {
    await apiRequest("/books/" + book._id, { method: "DELETE" });
    allBooks = allBooks.filter(function (item) { return item._id !== book._id; });
    filterBooks();
    showMessage("bookMessage", "Book deleted.");
  } catch (error) {
    showMessage("bookMessage", error.message, true);
  }
}

function openBook(book) {
  currentBook = book;
  document.getElementById("modalTitle").textContent = book.title;
  document.getElementById("modalMeta").textContent = book.author + " • ISBN " + book.isbn + " • " + (book.category || "No category");
  document.getElementById("modalCopies").textContent = "Total: " + book.totalCopies + " | Out: " +
    (book.totalCopies - book.availableCopies) + " | Available: " + book.availableCopies;
  var payload = "LIBMS:BOOK:" + book._id + ":" + book.isbn;
  document.getElementById("bookQrText").textContent = payload;
  var qrBox = document.getElementById("bookQr");
  qrBox.innerHTML = "";
  if (window.QRCode) {
    new QRCode(qrBox, { text: payload, width: 160, height: 160 });
  } else {
    qrBox.textContent = "QR code needs internet (qrcode library did not load).";
  }
  openModal("bookModal");
}

function editFromModal() {
  closeModal("bookModal");
  openEdit(currentBook);
}

function openEdit(book) {
  currentBook = book;
  document.getElementById("editTitle").value = book.title;
  document.getElementById("editAuthor").value = book.author;
  document.getElementById("editCategory").value = book.category || "";
  document.getElementById("editCopies").value = book.totalCopies;
  showMessage("editMessage", "");
  openModal("editModal");
}

async function saveEdit() {
  var update = {
    title: document.getElementById("editTitle").value.trim(),
    author: document.getElementById("editAuthor").value.trim(),
    category: document.getElementById("editCategory").value.trim(),
    totalCopies: Number(document.getElementById("editCopies").value)
  };
  try {
    var saved = await apiRequest("/books/" + currentBook._id, { method: "PUT", body: JSON.stringify(update) });
    allBooks = allBooks.map(function (book) { return book._id === saved._id ? saved : book; });
    filterBooks();
    closeModal("editModal");
    showMessage("bookMessage", "Book updated.");
  } catch (error) {
    showMessage("editMessage", error.message, true);
  }
}
