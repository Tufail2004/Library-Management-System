const Book = require("../models/Book");
const Issue = require("../models/Issue");
const {
  check,
  found,
  list,
  str,
  integer,
  paise,
  search,
  router,
  transaction,
} = require("../services/common");
const { audit } = require("../models/Operations");
const { date } = require("../services/dates");
const { visible, resize, sync, releaseExpired } = require("../services/inventory");
const r = router();
async function catalogue(req) {
  const q = req.query;
  const filter = { ...visible, ...search(q.q, ["title", "author", "isbn", "copies.code"]) };
  if (q.category) filter.category = str(q.category);
  if (q.stock === "out") filter.availableCopies = 0;
  if (q.stock === "in") filter.availableCopies = { $gt: 0 };
  if (q.stock === "low") filter.availableCopies = { $gt: 0, $lte: 2 };
  if (["Lost", "Damaged", "Maintenance", "Reserved"].includes(q.stock))
    filter["copies.status"] = q.stock;
  return list(
    Book,
    filter,
    q,
    ["title", "author", "category", "availableCopies", "createdAt"],
    "-copies"
  );
}
r.get("/", async (req) => {
  await releaseExpired();
  return catalogue(req);
});
r.get("/categories", () => Book.distinct("category", visible));
r.get("/stock", async (req) => {
  await releaseExpired();
  const [row] = await Book.aggregate([
    { $match: visible },
    {
      $group: {
        _id: null,
        totalBooks: { $sum: 1 },
        totalCopies: { $sum: "$totalCopies" },
        copiesAvailable: { $sum: "$availableCopies" },
        outOfStockBooks: { $sum: { $cond: [{ $eq: ["$availableCopies", 0] }, 1, 0] } },
      },
    },
  ]);
  const counts = row || { totalBooks: 0, totalCopies: 0, copiesAvailable: 0, outOfStockBooks: 0 };
  const page = await catalogue(req);
  const books = page.items || page;
  const grouped = await Issue.aggregate([
    { $match: { returnDate: null, book: { $in: books.map((b) => b._id) } } },
    { $group: { _id: "$book", n: { $sum: 1 } } },
  ]);
  const issued = new Map(grouped.map((item) => [String(item._id), item.n]));
  for (const b of books) b.copiesOut = issued.get(String(b._id)) || 0;
  return {
    ...counts,
    copiesOut: await Issue.countDocuments({ returnDate: null }),
    books,
  };
});
r.get("/:id", async (req) => found(await Book.findOne({ _id: req.params.id, ...visible })));
async function save(req) {
  const input = req.body;
  const book = req.params.id
    ? found(await Book.findOne({ _id: req.params.id, ...visible }))
    : new Book();
  for (const name of [
    "title",
    "author",
    "isbn",
    "category",
    "publisher",
    "edition",
    "language",
    "rack",
    "shelf",
    "condition",
    "coverColour",
    "cover",
    "purchaseDate",
  ]) {
    if (name in input)
      book[name] = str(
        input[name],
        name === "cover" ? 1000 : 200,
        ["title", "author", "isbn"].includes(name)
      );
  }
  check(!book.cover || /^https:\/\//.test(book.cover), "Use HTTPS for images");
  check(/^#[a-f\d]{6}$/i.test(book.coverColour), "Invalid cover colour");
  if (book.purchaseDate) date(book.purchaseDate);
  if ("year" in input) book.year = input.year ? integer(input.year, 1, 9999) : undefined;
  if ("purchasePrice" in input)
    book.purchasePaise = input.purchasePrice === "" ? undefined : paise(input.purchasePrice);
  resize(book, integer(input.totalCopies ?? book.totalCopies, 1, 2000));
  await book.save();
  await audit(req, req.params.id ? "Book updated" : "Book created", book.id);
  return book;
}
r.post("/", (req) => transaction(() => save(req)));
r.put("/:id", (req) => transaction(() => save(req)));
r.put("/:id/copies/:code", (req) =>
  transaction(async () => {
    const book = found(await Book.findOne({ _id: req.params.id, ...visible }));
    const item = found(book.copies.find((c) => c.code === req.params.code));
    check(
      !item.holder &&
        !["Retired", "Issued"].includes(item.status) &&
        ["Available", "Lost", "Damaged", "Reserved", "Maintenance"].includes(req.body.status),
      "Return the copy or release its hold first",
      409
    );
    item.status = req.body.status;
    sync(book);
    await book.save();
    await audit(req, "Copy updated", book.id, item.code + " " + item.status);
    return book;
  })
);
r.delete("/:id", (req) =>
  transaction(async () => {
    const book = found(await Book.findById(req.params.id));
    check(
      !book.copies.some((c) => ["Issued", "Reserved"].includes(c.status)) &&
        !(await Issue.exists({ book: book._id, returnDate: null })),
      "Return issued copies and release holds first",
      409
    );
    book.archived = true;
    await book.save();
    await audit(req, "Book archived", book.id);
  })
);
module.exports = r;
module.exports.catalogue = catalogue;
