const Issue = require("../models/Issue");
const {
  router,
  found,
  check,
  admin,
  str,
  transaction,
  paise,
  search,
  paging,
} = require("../services/common");
const { loanStages, loanView } = require("../services/loans");
const { prepare, returnBook, renew, releaseExpired } = require("../services/inventory");
const { audit } = require("../models/Operations");
const { record } = require("../services/money");
const { range, instant } = require("../services/dates");
const r = router();
async function issues(req, conditions = {}) {
  const q = req.query;
  const filter = {
    ...search(q.q, ["bookTitle", "memberName", "memberId", "copyCode", "bookIsbn"]),
    ...conditions,
  };
  if (q.status === "returned") filter.status = "returned";
  if (["active", "open", "overdue"].includes(q.status)) filter.returnDate = null;
  if (q.copy) filter.copyCode = str(q.copy);
  if (q.book)
    filter.book = require("mongoose").Types.ObjectId.createFromHexString(str(q.book, 24, true));
  if (q.from || q.to) filter.issueDate = range(q, req.settings.timeZone);
  const { page, limit, skip } = paging(q);
  const post = {};
  if (["active", "overdue"].includes(q.status)) post.status = q.status;
  if (q.state) post.state = str(q.state);
  const [result] = await Issue.aggregate([
    { $match: filter },
    ...loanStages(),
    { $match: post },
    { $sort: { issueDate: -1, _id: -1 } },
    { $facet: { items: [{ $skip: skip }, { $limit: limit }], count: [{ $count: "n" }] } },
  ]);
  return q.page ? { items: result.items, total: result.count[0]?.n || 0, page, limit } : result.items;
}
r.get("/", (req) => issues(req));
r.get("/overdue", (req) => {
  req.query.status = "overdue";
  return issues(req);
});
r.get("/fines", async (req) => {
  const [summary] = await Issue.aggregate([
    ...loanStages(),
    {
      $group: {
        _id: null,
        collected: { $sum: "$paidPaise" },
        pending: { $sum: "$balance" },
        returnsDone: { $sum: { $cond: [{ $eq: ["$status", "returned"] }, 1, 0] } },
        overdueCount: { $sum: { $cond: [{ $eq: ["$status", "overdue"] }, 1, 0] } },
      },
    },
  ]);
  const list = await Issue.aggregate([
    ...loanStages(),
    { $match: { finePaise: { $gt: 0 } } },
    { $sort: { dueDate: 1 } },
    { $limit: 100 },
  ]);
  return {
    collected: (summary?.collected || 0) / 100,
    pending: (summary?.pending || 0) / 100,
    returnsDone: summary?.returnsDone || 0,
    overdueCount: summary?.overdueCount || 0,
    list,
  };
});
r.get("/reports", async (req) => {
  const issueDate = range(req.query, req.settings.timeZone);
  const rank = (field) => [
    { $group: { _id: field, count: { $sum: 1 }, memberName: { $first: "$memberName" } } },
    { $sort: { count: -1 } },
    { $limit: 5 },
  ];
  const [result] = await Issue.aggregate([
    { $match: { issueDate } },
    { $facet: { mostIssued: rank("$bookTitle"), topReaders: rank("$memberId") } },
  ]);
  return {
    mostIssued: result.mostIssued.map((i) => ({ bookTitle: i._id, count: i.count })),
    topReaders: result.topReaders.map((i) => ({ ...i, memberId: i._id })),
  };
});
r.post("/preview", async (req) => {
  await releaseExpired();
  return prepare(req);
});
r.post("/", (req) => transaction(() => prepare(req, true)));
r.post("/:id/return", (req) => transaction(() => returnBook(req)));
r.post("/:id/renew", (req) =>
  transaction(async () => renew(req, found(await Issue.findById(req.params.id))))
);
r.post("/:id/reconcile", (req) =>
  transaction(async () => {
    admin(req);
    const loan = found(await Issue.findById(req.params.id));
    check(loanView(loan).state === "Review", "Already reconciled", 409);
    loan.finePaise = Math.round(loan.fine * 100);
    check(["paid", "unpaid"].includes(req.body.status), "Select the verified payment status");
    if (req.body.status === "paid") {
      const at = instant(req.body.date, req.settings.timeZone);
      check(at <= new Date(), "Payment cannot be in the future");
      await record(req, {
        member: loan.member,
        loan: loan._id,
        title: loan.bookTitle,
        category: "Book fines",
        amount: loan.finePaise,
        method: req.body.method,
        at,
        source: "fine-" + loan.id,
      });
      loan.paidPaise = loan.finePaise;
    } else loan.paidPaise = 0;
    await loan.save();
    await audit(req, "Historical fine reconciled", loan.id, req.body.status);
    return loanView(loan);
  })
);
for (const action of ["payment", "waive"])
  r.post("/:id/" + action, (req) =>
    transaction(async () => {
      const loan = found(await Issue.findById(req.params.id));
      const amount = paise(req.body.amount);
      check(
        amount > 0 && amount <= loanView(loan).balance,
        "Amount must be within the unpaid balance",
        409
      );
      let receipt;
      if (action === "waive") {
        admin(req);
        loan.waiverReason = str(req.body.reason, 300, true);
        loan.waivedPaise = (loan.waivedPaise || 0) + amount;
        await audit(req, "Fine waived", loan.id, amount + " paise");
      } else {
        loan.paidPaise = (loan.paidPaise || 0) + amount;
        receipt = await record(req, {
          member: loan.member,
          loan: loan._id,
          title: loan.bookTitle,
          category: "Book fines",
          amount,
          method: req.body.method,
        });
      }
      await loan.save();
      return { loan: loanView(loan), receipt };
    })
  );
module.exports = r;
module.exports.issues = issues;
