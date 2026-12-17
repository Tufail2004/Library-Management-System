const bookFields = {
  title: "Title",
  author: "Author",
  isbn: "ISBN",
  category: "Category",
  publisher: "Publisher",
  edition: "Edition",
  year: "Publication year",
  language: "Language",
  rack: "Rack",
  shelf: "Shelf",
  purchaseDate: "Purchase date",
  purchasePrice: "Price in INR",
  condition: "Condition",
  cover: "Cover image URL",
  coverColour: "Cover colour",
  totalCopies: "Total copies",
};
const bookKeys = Object.keys(bookFields);
const bookValue = (b, key) =>
  key === "purchasePrice" && b.purchasePaise != null ? b.purchasePaise / 100 : b[key];
let catalogue;
function editBook(b = {}) {
  const fields = bookKeys.map((key) => {
    const type =
      {
        year: "number",
        totalCopies: "number",
        purchasePrice: "number",
        purchaseDate: "date",
        cover: "url",
        coverColour: "color",
      }[key] || "text";
    return field(
      key,
      bookFields[key],
      type,
      bookValue(b, key) ?? ({ totalCopies: 1, coverColour: "#2e4a3b" }[key] || ""),
      ["title", "author", "isbn", "totalCopies"].includes(key)
    );
  });
  ask(
    b._id ? "Edit book" : "Add book",
    [
      grid(...fields),
      b._id ? el("small", "", "Reducing stock retires the newest available copies.") : null,
    ],
    "Save book",
    async (data) => {
      await send("/books" + (b._id ? "/" + b._id : ""), data, b._id ? "PUT" : "POST");
      const category = $("select[name=category]");
      if (data.category && category && ![...category.options].some((c) => c.value === data.category))
        category.add(new Option(data.category, data.category));
      await catalogue.load();
      toast("Book saved.");
    }
  );
}
async function labels(b, copies) {
  const barcode = (await import("./barcode.mjs")).default;
  const sheet = el("div", "labels");
  for (const item of copies) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    barcode(svg, item.code, { format: "CODE128", width: 2, height: 70, fontSize: 20, margin: 18 });
    sheet.append(el("div", "", b.title, svg));
  }
  printPage("Copy labels", sheet);
}
async function openBook(id) {
  const b = await apiRequest("/books/" + id);
  const copies = b.copies.filter((c) => c.status !== "Retired");
  const qr = await qrCode("LIBMS:BOOK:" + b._id + ":" + b.isbn);
  const details = el("dl");
  for (const k of bookKeys) {
    const v = bookValue(b, k);
    if (v != null && v !== "" && !["cover", "coverColour", "title"].includes(k))
      details.append(el("dt", "", bookFields[k]), el("dd", "", k === "purchasePrice" ? inr(v) : v));
  }
  const d = modal(
    b.title,
    grid(details, qr),
    row(
      button("Edit", () => {
        d.close();
        editBook(b);
      }),
      button("Print all / Save PDF", () => labels(b, copies)),
      button("Archive", () =>
        dialogConfirm("Archive title?", b.title, "Archive", async () => {
          await send("/books/" + id, {}, "DELETE");
          d.close();
          await catalogue.load();
        })
      )
    ),
    table(
      ["Barcode", "Status", "Actions"],
      copies.map((c) => [
        c.code,
        c.status,
        row(
          button("Label", () => labels(b, [c]), "small ghost"),
          !c.holder && c.status !== "Issued"
            ? button(
                "Change",
                () => {
                  ask(
                    c.code,
                    [
                      field(
                        "status",
                        "Copy status",
                        ["Available", "Reserved", "Lost", "Damaged", "Maintenance"],
                        c.status
                      ),
                    ],
                    "Update",
                    async (data) => {
                      await send("/books/" + id + "/copies/" + encode(c.code), data, "PUT");
                      d.close();
                      await catalogue.load();
                      await openBook(id);
                    }
                  );
                },
                "small ghost"
              )
            : null
        ),
      ])
    )
  );
}
function importBooks() {
  const file = field("file", "CSV file", "file", "", true);
  file.lastChild.accept = ".csv";
  const result = el("p", "muted");
  const d = modal(
    "Import titles",
    el(
      "p",
      "muted",
      "Use the exported CSV headers. Each row creates a title. Duplicate ISBNs are skipped."
    ),
    file,
    result
  );
  d.append(
    button(
      "Import",
      async () => {
        const input = file.lastChild.files[0];
        if (!input || input.size > 2000000) throw Error("Choose a CSV file under 2 MB.");
        const csv = (await import("./csv.mjs")).default;
        const parsed = csv.parse(await input.text(), { header: true, skipEmptyLines: "greedy" });
        if (
          parsed.errors.length ||
          !["title", "isbn", "author"].every((k) => parsed.meta.fields.includes(k))
        )
          throw Error("Check CSV headers and column counts.");
        const failures = [];
        for (const [i, b] of parsed.data.entries()) {
          try {
            await send(
              "/books",
              Object.fromEntries(bookKeys.filter((k) => b[k]).map((k) => [k, b[k]]))
            );
          } catch (e) {
            failures.push("Row " + (i + 2) + " · " + e.message);
          }
          result.textContent = i + 1 + " processed";
        }
        result.textContent = parsed.data.length - failures.length + " imported. " + failures.join(" ");
        await catalogue.load();
      },
      ""
    )
  );
}
function loadBooks() {
  const category = field("category", "Category", [["", "All categories"]]);
  const filters = options([
    field("q", "Title, author, ISBN or barcode", "search", params.get("q") || ""),
    category,
    field(
      "stock",
      "Stock",
      [
        ["", "All stock"],
        ["in", "Available"],
        ["low", "Low stock"],
        ["out", "Out of stock"],
        "Reserved",
        "Damaged",
        "Lost",
        "Maintenance",
      ],
      params.get("stock")
    ),
    field("sort", "Sort by", ["title", "author", "availableCopies", "createdAt"]),
    field("order", "Order", [
      ["asc", "Ascending"],
      ["desc", "Descending"],
    ]),
  ]);
  catalogue = paged("/books", filters, (data) =>
    table(
      ["Title", "Author", "ISBN", "Category", "Stock", "Actions"],
      data.items.map((b) => {
        const image = b.cover
          ? Object.assign(el("img", "cover"), { src: b.cover, loading: "lazy", alt: "" })
          : el("span", "tile", icon("book-open"));
        if (!b.cover && /^#[0-9a-f]{6}$/i.test(b.coverColour)) image.style.color = b.coverColour;
        return [
          row(image, b.title),
          b.author,
          b.isbn,
          b.category,
          pill(
            b.availableCopies + " of " + b.totalCopies,
            b.availableCopies === 0 ? "red" : b.availableCopies <= 2 ? "amber" : "green"
          ),
          row(
            button("Details", () => openBook(b._id), "ghost small"),
            button("Edit", () => editBook(b), "ghost small")
          ),
        ];
      }),
      "No titles found. Add a book or change the filters."
    )
  );
  apiRequest("/books/categories").then(items => {
    const select = category.lastChild;
    for (const item of items)
      if (item && ![...select.options].some((option) => option.value === item))
        select.add(new Option(item, item));
  }).catch(error => toast(error.message, true));
  if (params.has("new")) editBook();
  if (params.has("id")) openBook(params.get("id")).catch(error => toast(error.message, true));
  return stack(
    horizontal(
      "Catalogue",
      row(
        button("Import CSV", importBooks),
        button("Export CSV", async () => {
          const rows = await allPages("/books", query(filters));
          await exportRows(
            "Books",
            bookKeys,
            rows.map((b) => bookKeys.map((k) => bookValue(b, k)))
          );
        }),
        button("Add book", () => editBook(), "", "book-plus")
      )
    ),
    card("", catalogue.node)
  );
}
start(loadBooks);
