const Notice = require("../models/Notice");
const Member = require("../models/Member");
const Issue = require("../models/Issue");
const Booking = require("../models/SeatBooking");
const Waiting = require("../models/WaitingList");
const Book = require("../models/Book");
const Request = require("../models/Request");
const { visible } = require("./inventory");
const { day, date, addDays, iso } = require("./dates");
const { todayDate, slot, freeChairs } = require("./seats");
const { loanStages } = require("./loans");
async function reminders(user, s) {
  const today = todayDate(s);
  const upcoming = addDays(today, 3);
  const actions = [];
  function add(category, key, message) {
    if (user.muted.includes(category)) return;
    actions.push({
      updateOne: {
        filter: { user: user._id, key },
        update: { $setOnInsert: { category, message, createdAt: new Date(), read: false } },
        upsert: true,
      },
    });
  }
  const members = Member.find({
    ...visible,
    expiry: { $gt: "", $lte: iso(upcoming) },
  })
    .select("expiry memberId")
    .lean()
    .cursor();
  for await (const m of members) {
    const expired = m.expiry < iso(today);
    add(
      "Membership",
      "membership/" + m._id + "/" + m.expiry + "/" + expired,
      m.memberId + " · Membership " + (expired ? "expired " : "expires ") + m.expiry
    );
  }
  const loans = Issue.aggregate([
    { $match: { $or: [{ returnDate: null }, { fine: { $gt: 0 } }] } },
    ...loanStages(),
    {
      $match: {
        $or: [{ returnDate: null, dueDate: { $lt: addDays(upcoming, 1) } }, { balance: { $gt: 0 } }],
      },
    },
  ]).cursor();
  for await (const i of loans) {
    const days =
      (date(day(i.dueDate, i.policy?.timeZone)) - date(day(new Date(), i.policy?.timeZone))) / 86400000;
    const key = "book/" + i._id + "/" + i.dueDate.getTime();
    if (i.status !== "returned" && days <= 3)
      add(
        "Books",
        key + "/" + Math.max(-1, days),
        i.bookTitle +
          " · " +
          (days < 0
            ? "Overdue"
            : days === 0
              ? "Due today"
              : days === 1
                ? "Due tomorrow"
                : "Due in " + days + " days")
      );
    if (i.balance) add("Payments", key + "/fine", "Unpaid fine · " + i.bookTitle);
  }
  for await (const b of Booking.find({
    status: { $ne: "cancelled" },
    $or: [{ endDate: { $lte: upcoming } }, { paymentStatus: "pending" }],
  })
    .lean()
    .cursor()) {
    const key = "seat/" + b._id + "/" + iso(b.endDate);
    if (b.endDate <= upcoming)
      add(
        "Membership",
        key + (b.endDate < today ? "/expired" : ""),
        "Chair " + b.chairNo + " · " + (b.endDate < today ? "Expired " : "Expires ") + iso(b.endDate)
      );
    if (b.paymentStatus === "pending")
      add("Payments", key + "/payment", "Payment pending · Chair " + b.chairNo);
  }
  for await (const item of Request.find({ status: "Pending" })
    .lean()
    .cursor()) {
    add(
      "Requests",
      "request/" + item._id + item.status,
      item.kind + " · " + item.title + " · " + item.status
    );
  }
  for await (const book of Book.find({ ...visible, availableCopies: { $lte: 2 } })
    .select("title availableCopies")
    .lean()
    .cursor()) {
    add(
      "Stock",
      "stock/" + book._id + "/" + book.availableCopies,
      book.title + " · " + book.availableCopies + " available"
    );
  }
  const freeSlots = new Map();
  for await (const w of Waiting.find({ status: "waiting" }).sort({ addedDate: 1 }).lean().cursor()) {
    if (s.holidays.includes(iso(today)) || !s.plans.some((p) => p.key === w.planType)) continue;
    let b;
    try {
      b = slot(s, { planType: w.planType, startTime: w.wantedStartTime });
    } catch {
      continue;
    }
    const key = w.planType + "/" + w.wantedStartTime;
    if (!freeSlots.has(key)) freeSlots.set(key, (await freeChairs(s, b)).length);
    if (freeSlots.get(key))
      add(
        "Seats",
        "free/" + w._id + "/" + iso(today),
        "Waiting list · Seat available for " + w.wantedStartTime
      );
  }
  if (actions.length) await Notice.bulkWrite(actions, { ordered: false });
}
module.exports = reminders;
