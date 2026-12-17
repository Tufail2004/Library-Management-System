const Book = require("../models/Book");
const Issue = require("../models/Issue");
const Booking = require("../models/SeatBooking");
const Waiting = require("../models/WaitingList");
const Transaction = require("../models/Transaction");
const { map } = require("../routes/seatRoutes");
const { loanStages } = require("./loans");
const { visible } = require("./inventory");
const { todayDate, refreshBookings, current } = require("./seats");
const { iso, addDays, instant } = require("./dates");
const { revenue, cost } = require("./money");
const seatBalance = {
  $max: [
    0,
    {
      $subtract: [
        {
          $ifNull: [
            "$chargePaise",
            { $round: [{ $multiply: [{ $add: ["$price", "$lockerPrice"] }, 100] }, 0] },
          ],
        },
        { $ifNull: ["$paidPaise", { $round: [{ $multiply: ["$amountPaid", 100] }, 0] }] },
      ],
    },
  ],
};
const count = (condition) => ({ $sum: { $cond: [condition, 1, 0] } });
async function finances(s, seatsOnly = false) {
  const d = todayDate(s),
    tz = s.timeZone;
  const at = (n) => instant(iso(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1))), tz);
  const month = { $gte: ["$at", at(0)] };
  const today = { $gte: ["$at", instant(iso(d), tz)] };
  const condition = (test, value) => ({ $sum: { $cond: [test, value, 0] } });
  const [[summary], [bookings], loans] = await Promise.all([
    Transaction.aggregate([
      {
        $match: {
          at: { $gte: at(-1), $lt: at(1) },
          ...(seatsOnly ? { booking: { $exists: true } } : {}),
        },
      },
      {
        $group: {
          _id: null,
          income: condition(month, revenue),
          expenses: condition(month, cost),
          last: condition({ $not: [month] }, revenue),
          today: condition(today, revenue),
          fines: condition({ $and: [month, { $eq: ["$category", "Book fines"] }] }, revenue),
          locker: condition(month, {
            $cond: [{ $eq: ["$type", "Refund"] }, { $multiply: ["$locker", -1] }, "$locker"],
          }),
        },
      },
    ]),
    Booking.aggregate([
      { $match: { status: { $ne: "cancelled" } } },
      { $group: { _id: null, total: { $sum: seatBalance } } },
    ]),
    seatsOnly
      ? []
      : Issue.aggregate([...loanStages(), { $group: { _id: null, total: { $sum: "$balance" } } }]),
  ]);
  return {
    income: 0,
    expenses: 0,
    last: 0,
    today: 0,
    fines: 0,
    locker: 0,
    ...summary,
    pending: (bookings?.total || 0) + (loans[0]?.total || 0),
    profit: (summary?.income || 0) - (summary?.expenses || 0),
  };
}
async function seatSummary(req, withIncome = true) {
  const s = req.settings,
    d = todayDate(s);
  await refreshBookings(s);
  const soon = { status: "active", endDate: { $gte: d, $lte: addDays(d, 3) } };
  const [seats, [totals], expiringSoon, waiting, fees] = await Promise.all([
    map(s),
    Booking.aggregate([
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          active: count({ $and: [{ $eq: ["$status", "active"] }, { $lte: ["$startDate", d] }] }),
          expired: count({ $eq: ["$status", "expired"] }),
          soon: count({
            $and: [
              { $eq: ["$status", "active"] },
              { $lte: ["$endDate", soon.endDate.$lte] },
              { $gte: ["$endDate", d] },
            ],
          }),
        },
      },
    ]),
    Booking.find(soon).select("memberName chairNo endDate").sort({ endDate: 1 }).limit(5),
    Waiting.countDocuments({ status: "waiting" }),
    withIncome ? finances(s, true) : null,
  ]);
  return {
    totalAdmissions: totals?.total || 0,
    active: totals?.active || 0,
    expired: totals?.expired || 0,
    soon: totals?.soon || 0,
    waiting,
    chairsBookedNow: seats.bookedNow,
    chairsFreeNow: seats.freeNow,
    total: seats.totalChairs,
    reserved: seats.reserved,
    sittingNow: seats.sittingNow,
    expiringSoon,
    ...(fees ? { thisMonthIncome: fees.income / 100, pendingTotal: fees.pending / 100 } : {}),
  };
}
async function seatReport(req) {
  await refreshBookings(req.settings);
  const fees = await finances(req.settings, true);
  const slots = await Booking.aggregate([
    { $match: current },
    { $group: { _id: { start: "$startTime", hours: "$planHours" }, n: { $sum: 1 } } },
  ]);
  const hours = Array(24).fill(0);
  for (const { _id, n } of slots)
    for (let i = 0; i < Math.ceil(_id.hours); i++) hours[(Number(_id.start.slice(0, 2)) + i) % 24] += n;
  const plans = await Booking.aggregate([
    { $match: current },
    { $group: { _id: "$planType", n: { $sum: 1 } } },
  ]);
  const amount = (key) => plans.find((p) => p._id === key)?.n || 0;
  return {
    thisMonthIncome: fees.income / 100,
    lastMonthIncome: fees.last / 100,
    pendingTotal: fees.pending / 100,
    lockerIncome: fees.locker / 100,
    plans,
    fourHourCount: amount("4hour"),
    eightHourCount: amount("8hour"),
    trialToday: await Booking.countDocuments({
      ...current,
      planType: "trial",
      startDate: todayDate(req.settings),
    }),
    busyTimes: hours
      .map((count, i) => ({ time: String(i).padStart(2, "0") + ":00", count }))
      .filter((h) => h.count)
      .sort((a, b) => b.count - a.count)
      .slice(0, 5),
  };
}
async function dashboard(req) {
  const [stock, alerts, loans, seats, finance, requests] = await Promise.all([
    Book.aggregate([
      { $match: visible },
      {
        $group: {
          _id: null,
          titles: { $sum: 1 },
          copies: { $sum: "$totalCopies" },
          available: { $sum: "$availableCopies" },
          out: count({ $eq: ["$availableCopies", 0] }),
        },
      },
    ]),
    Book.find({ ...visible, availableCopies: { $lte: 2 } })
      .sort({ availableCopies: 1 })
      .limit(5)
      .select("title availableCopies"),
    Issue.aggregate([
      { $match: { returnDate: null } },
      ...loanStages(),
      {
        $facet: {
          recent: [{ $sort: { issueDate: -1 } }, { $limit: 8 }],
          overdue: [{ $match: { status: "overdue" } }, { $count: "n" }],
          open: [{ $count: "n" }],
          attention: [
            { $match: { dueDate: { $lte: addDays(new Date(), 1) } } },
            { $sort: { dueDate: 1 } },
            { $limit: 5 },
          ],
        },
      },
    ]),
    seatSummary(req, false),
    req.user.role === "admin" ? finances(req.settings) : null,
    require("../models/Request").countDocuments({ status: "Pending", kind: "Renew" }),
  ]);
  return {
    stock: stock[0] || { titles: 0, copies: 0, available: 0, out: 0 },
    alerts,
    loans: {
      ...loans[0],
      requests,
    },
    seats,
    finance,
  };
}
module.exports = { seatSummary, seatReport, finances, dashboard, seatBalance };
