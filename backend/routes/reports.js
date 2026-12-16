const Issue = require("../models/Issue");
const Book = require("../models/Book");
const Booking = require("../models/SeatBooking");
const Entry = require("../models/SeatEntry");
const Transaction = require("../models/Transaction");
const { loanStages } = require("../services/loans");
const { visible, releaseExpired } = require("../services/inventory");
const { refreshBookings } = require("../services/seats");
const { range, date } = require("../services/dates");
const { router, admin, search, check, str, paging } = require("../services/common");
const { dashboard, seatBalance } = require("../services/summary");
const { revenue, cost } = require("../services/money");
const r = router();
r.get("/dashboard", async (req) => {
  await releaseExpired();
  return dashboard(req);
});
function definition(req, member) {
  const { query: q, settings: s } = req;
  const period = range(q, s.timeZone);
  const scope = member ? { member } : {};
  const match = (key, fields) => ({
    ...scope,
    ...(q.from || q.to ? { [key]: period } : {}),
    ...search(q.q, fields),
  });
  switch (q.kind) {
    case "transactions":
    case "collections": {
      const filter = match("at", ["receipt", "title", "category", "actor"]);
      if (!member && q.kind === "transactions") admin(req);
      if (q.kind === "collections") filter.category = "Book fines";
      else if (q.category)
        filter.category = q.category === "Locker fees" ? "Membership fees" : str(q.category);
      if (q.method) filter.method = str(q.method);
      if (q.type) filter.type = str(q.type);
      const stages = [{ $match: filter }];
      if (q.category === "Locker fees" || q.category === "Membership fees") {
        const amount = q.category === "Locker fees" ? "$locker" : { $subtract: ["$amount", "$locker"] };
        stages.push(
          { $set: { category: q.category, portion: amount } },
          { $match: { portion: { $gt: 0 } } }
        );
      }
      return [
        Transaction,
        stages,
        ["at", "category", "amount"],
        member ? { actor: 0, description: 0, original: 0 } : {},
      ];
    }
    case "bookings": {
      const filter = { ...scope, ...search(q.q, ["memberName", "memberId", "planType"]) };
      if (q.from) filter.endDate = { $gte: date(q.from) };
      if (q.to) filter.startDate = { $lte: date(q.to) };
      if (q.status) filter.status = str(q.status);
      if (q.pending) Object.assign(filter, { paymentStatus: "pending", status: { $ne: "cancelled" } });
      return [
        Booking,
        [{ $match: filter }, { $set: { balance: seatBalance } }],
        ["startDate", "endDate", "memberName", "chairNo"],
        { payments: 0, history: 0, createdBy: 0 },
      ];
    }
    case "attendance":
      return [
        Entry,
        [
          { $match: match("entryTime", ["memberName"]) },
          {
            $set: {
              duration: { $cond: ["$exitTime", { $subtract: ["$exitTime", "$entryTime"] }, null] },
            },
          },
        ],
        ["entryTime", "memberName", "duration"],
        { corrections: 0 },
      ];
    case "inventory":
    case "damage": {
      check(!member);
      const filter = { ...visible, ...search(q.q, ["title", "isbn", "author", "copies.code"]) };
      if (q.from || q.to) filter.createdAt = period;
      const damage = q.kind === "damage";
      return [
        Book,
        [
          { $match: filter },
          ...(damage
            ? [{ $unwind: "$copies" }, { $match: { "copies.status": { $in: ["Damaged", "Lost"] } } }]
            : []),
        ],
        ["createdAt", "title", "availableCopies"],
        damage ? {} : { copies: 0 },
      ];
    }
    case "loans":
    case "fines":
    case "overdue": {
      const post = {};
      if (q.kind === "overdue") post.status = "overdue";
      if (q.kind === "fines") post.finePaise = { $gt: 0 };
      if (q.pending) post.balance = { $gt: 0 };
      if (q.state) post.state = str(q.state);
      return [
        Issue,
        [
          { $match: match("issueDate", ["memberName", "bookTitle", "memberId", "copyCode"]) },
          ...loanStages(),
          { $match: post },
        ],
        ["issueDate", "dueDate", "balance", "bookTitle"],
        member ? { waiverReason: 0 } : {},
      ];
    }
    default:
      check(false, "Unknown report");
  }
}
async function report(req, member) {
  if (req.query.kind === "bookings") await refreshBookings(req.settings);
  const [model, stages, sorts, projection] = definition(req, member);
  const q = req.query;
  const { page, limit, skip } = paging(q);
  const sort = sorts.includes(q.sort) ? q.sort : sorts[0];
  const totals = { _id: null, total: { $sum: 1 } };
  if (model === Transaction)
    Object.assign(totals, { income: { $sum: revenue }, expenses: { $sum: cost } });
  if (model === Entry) totals.duration = { $sum: "$duration" };
  if (model === Issue)
    Object.assign(totals, { pending: { $sum: "$balance" }, paid: { $sum: "$paidPaise" } });
  const items = [
    { $sort: { [sort]: q.order === "asc" ? 1 : -1, _id: 1 } },
    { $skip: skip },
    { $limit: limit },
  ];
  if (Object.keys(projection).length) items.push({ $project: projection });
  const amountFilter =
    model === Transaction ? [{ $set: { amount: { $ifNull: ["$portion", "$amount"] } } }] : [];
  const [result] = await model.aggregate([
    ...stages,
    { $facet: { items, totals: [...amountFilter, { $group: totals }] } },
  ]);
  return { items: result.items, page, limit, total: 0, ...result.totals[0] };
}
r.get("/", (req) => report(req));
// Expand only actual occupied hours. Clip overnight visits to the selected
// date range and exclude unresolved check-ins older than 24 hours.
function attendanceSeries(period, timeZone) {
  const start = period.$gte;
  const end = period.$lt;
  const dateLabel = (format) => ({ $dateToString: { date: "$hour", format, timezone: timeZone } });
  const hours = [
    {
      $match: {
        entryTime: { $lt: end },
        $or: [
          { exitTime: { $gt: start } },
          { exitTime: null, entryTime: { $gte: new Date(Date.now() - 86400000) } },
        ],
      },
    },
    {
      $project: {
        chairNo: 1,
        first: {
          $dateTrunc: { date: { $max: ["$entryTime", start] }, unit: "hour", timezone: timeZone },
        },
        last: { $min: [{ $ifNull: ["$exitTime", "$$NOW"] }, end] },
      },
    },
    {
      $project: {
        chairNo: 1,
        first: 1,
        offset: {
          $range: [
            0,
            { $toInt: { $ceil: { $divide: [{ $subtract: ["$last", "$first"] }, 3600000] } } },
          ],
        },
      },
    },
    { $unwind: "$offset" },
    { $set: { hour: { $add: ["$first", { $multiply: ["$offset", 3600000] }] } } },
    { $group: { _id: { date: dateLabel("%Y-%m-%d"), hour: dateLabel("%H:00"), chair: "$chairNo" } } },
    {
      $facet: {
        seats: [
          { $group: { _id: { date: "$_id.date", chair: "$_id.chair" } } },
          { $group: { _id: "$_id.date", count: { $sum: 1 } } },
          { $sort: { _id: 1 } },
        ],
        hours: [{ $group: { _id: "$_id.hour", count: { $sum: 1 } } }, { $sort: { _id: 1 } }],
      },
    },
  ];
  return Entry.aggregate(hours);
}
async function analytics(req) {
  const { query: q, settings: s } = req;
  const period = range(q, s.timeZone);
  const key = (field, format = "%Y-%m-%d") => ({
    $dateToString: { date: "$" + field, format, timezone: s.timeZone },
  });
  const by = (field, id = key(field)) => [
    { $match: { [field]: period } },
    { $group: { _id: id, count: { $sum: 1 } } },
    { $sort: { _id: 1 } },
  ];
  const [issued, returned, members, books, [attendance], finance] = await Promise.all([
    Issue.aggregate(by("issueDate")),
    Issue.aggregate(by("returnDate")),
    Booking.aggregate(by("createdAt")),
    Issue.aggregate([...by("issueDate", "$bookTitle"), { $sort: { count: -1 } }, { $limit: 10 }]),
    attendanceSeries(period, s.timeZone),
    req.user.role === "admin"
      ? Transaction.aggregate([
          { $match: { at: period } },
          {
            $facet: {
              monthly: [
                {
                  $group: {
                    _id: key("at", "%Y-%m"),
                    income: { $sum: revenue },
                    expenses: { $sum: cost },
                  },
                },
                { $sort: { _id: 1 } },
              ],
              methods: [
                { $match: { type: "Income" } },
                { $group: { _id: "$method", count: { $sum: 1 } } },
              ],
            },
          },
        ])
      : [],
  ]);
  return { issued, returned, members, books, ...attendance, ...finance[0] };
}
r.get("/charts", analytics);
module.exports = r;
module.exports.report = report;
