const { randomBytes } = require("node:crypto");
const Book = require("../models/Book");
const Issue = require("../models/Issue");
const Member = require("../models/Member");
const Request = require("../models/Request");
const { check, found, str, transaction } = require("./common");
const { day } = require("./dates");
const { loanView, policyFor, due } = require("./loans");
const { audit } = require("../models/Operations");
const visible = { archived: { $ne: true } };
function copy(status = "Available") {
  return { code: "C-" + randomBytes(6).toString("hex").toUpperCase(), status };
}
function sync(book) {
  const codes = new Set(book.copies.map((c) => c.code));
  check(codes.size === book.copies.length, "Duplicate barcode", 409);
  book.availableCopies = book.copies.filter((c) => c.status === "Available").length;
  book.totalCopies = book.copies.filter((c) => c.status !== "Retired").length;
}
function resize(book, total) {
  if (!book.isNew) check(book.copies.length, "Migrate this title before editing stock", 409);
  let difference = total - book.copies.filter((c) => c.status !== "Retired").length;
  while (difference > 0) {
    book.copies.push(copy());
    difference--;
  }
  for (const item of [...book.copies].reverse()) {
    if (difference === 0) break;
    if (item.status === "Available") {
      item.status = "Retired";
      difference++;
    }
  }
  check(!difference, "Only available copies can be retired", 409);
  sync(book);
}
async function releaseExpired() {
  const now = new Date();
  const books = Book.find({ "copies.holdUntil": { $lte: now } })
    .select("_id")
    .lean()
    .cursor();
  for await (const row of books)
    await transaction(async () => {
      const book = await Book.findById(row._id);
      for (const item of book.copies) {
        if (item.status !== "Reserved" || !item.holdUntil || item.holdUntil > now) continue;
        await Request.updateOne(
          { copyCode: item.code, status: "Approved" },
          { $set: { status: "Expired" } }
        );
        item.status = "Available";
        item.holder = undefined;
        item.holdUntil = undefined;
      }
      sync(book);
      await book.save();
    });
}
function eligible(member, settings) {
  check(
    !member.inactive &&
      !member.archived &&
      (!member.expiry || member.expiry >= day(new Date(), settings.timeZone)),
    "Inactive or expired membership",
    409
  );
}
async function prepare(req, save = false) {
  const { bookId, memberId, copyCode } = req.body;
  const filter = { _id: str(memberId, 24, true), ...visible };
  // Updating the member serializes simultaneous loans across different titles.
  const member = found(
    await (save ? Member.findOneAndUpdate(filter, { $inc: { changes: 1 } }) : Member.findOne(filter)),
    "Member not found"
  );
  eligible(member, req.settings);
  const book = found(await Book.findOne({ _id: str(bookId, 24, true), ...visible }), "Book not found");
  const policy = policyFor(req.settings);
  const open = await Issue.find({ member: member._id, returnDate: null }).select("book");
  check(open.length < policy.maxBooks, "Borrowing limit reached", 409);
  check(!open.some((i) => i.book.equals(book._id)), "Member already holds this title", 409);
  const held = book.copies.find((c) => c.holder?.equals(member._id) && c.holdUntil > new Date());
  const item = copyCode
    ? book.copies.find((c) => c.code === copyCode)
    : held || book.copies.find((c) => c.status === "Available");
  check(
    item && (item.status === "Available" || item === held),
    "Copy is unavailable. For legacy titles, check migration status.",
    409
  );
  check(!held || held === item, "Use the reserved copy " + held?.code, 409);
  const loan = {
    member: member._id,
    memberId: member.memberId,
    memberName: member.name,
    book: book._id,
    bookTitle: book.title,
    bookIsbn: book.isbn,
    copyCode: item.code,
    policy,
    dueDate: due(new Date(), policy),
  };
  if (!save) return loan;
  item.status = "Issued";
  item.holder = undefined;
  item.holdUntil = undefined;
  sync(book);
  await book.save();
  if (held)
    await Request.updateOne({ copyCode: item.code, status: "Approved" }, { status: "Collected" });
  const saved = await Issue.create(loan);
  await audit(req, "Book issued", saved.id, item.code);
  return saved;
}
async function returnBook(req) {
  const loan = found(await Issue.findById(req.params.id));
  check(!loan.returnDate, "Copy already returned", 409);
  const book = found(await Book.findById(loan.book));
  const item = book.copies.find((c) => c.code === loan.copyCode);
  check(item?.status === "Issued", "Check migration and copy status", 409);
  const now = new Date();
  const { fine, finePaise } = loanView(loan, now);
  const disposition = req.body.disposition || "Available";
  check(
    ["Available", "Lost", "Damaged", "Maintenance"].includes(disposition),
    "Choose a valid copy status"
  );
  Object.assign(loan, { fine, finePaise, disposition, status: "returned", returnDate: now });
  await loan.save();
  item.status = disposition;
  sync(book);
  await book.save();
  await Request.updateMany({ loan: loan._id, status: "Pending" }, { status: "Closed" });
  await audit(req, "Book returned", loan.id, item.code + " " + item.status);
  return loanView(loan);
}
async function renew(req, loan) {
  const policy = loan.policy || policyFor(req.settings);
  check(
    !loan.returnDate && !loanView(loan).daysLate && loan.renewCount < policy.renewals,
    "Loan is overdue, closed or at the renewal limit",
    409
  );
  eligible(found(await Member.findById(loan.member)), req.settings);
  loan.dueDate = due(loan.dueDate, policy);
  loan.policy = policy;
  loan.renewCount++;
  await loan.save();
  await audit(req, "Loan renewed", loan.id);
  return loan;
}
module.exports = { copy, visible, sync, resize, releaseExpired, eligible, prepare, returnBook, renew };
