require("dotenv").config();
const mongoose = require("mongoose");
mongoose.set("autoCreate", false);
mongoose.set("autoIndex", false);
const Book = require("../models/Book");
const Issue = require("../models/Issue");
const Booking = require("../models/SeatBooking");
const Entry = require("../models/SeatEntry");
const Transaction = require("../models/Transaction");
const { transaction, check } = require("../services/common");
const { copy } = require("../services/inventory");
require("../server");
const cents = (value) => Math.round(value * 100);
async function migrate(apply = false) {
  const counts = { titles: 0, admissions: 0, entries: 0, legacyFines: 0 };
  // Preflight every legacy record before creating indexes or making changes.
  const legacy = { "copies.0": { $exists: false } };
  for await (const b of Book.find(legacy).lean().cursor()) {
    const open = await Issue.countDocuments({ book: b._id, returnDate: null });
    check(
      Number.isSafeInteger(b.totalCopies) &&
        b.totalCopies >= 1 &&
        b.totalCopies - b.availableCopies === open,
      "Stock mismatch for title " + b._id
    );
    counts.titles++;
  }
  const duplicates = await Entry.aggregate([
    { $match: { exitTime: null } },
    {
      $lookup: {
        from: Booking.collection.name,
        localField: "booking",
        foreignField: "_id",
        as: "seat",
      },
    },
    { $group: { _id: { $arrayElemAt: ["$seat.member", 0] }, n: { $sum: 1 } } },
    { $match: { n: { $gt: 1 } } },
    { $limit: 1 },
  ]);
  check(!duplicates.length, "Resolve duplicate open attendance before migration");
  for await (const e of Entry.find({ member: { $exists: false } })
    .lean()
    .cursor()) {
    check(await Booking.exists({ _id: e.booking }), "Missing booking for attendance " + e._id);
    counts.entries++;
  }
  const old = { chargePaise: { $exists: false } };
  for await (const b of Booking.find(old).lean().cursor()) {
    check(
      [b.price, b.lockerPrice || 0, b.amountPaid || 0].every((v) => Number.isFinite(v) && v >= 0),
      "Invalid admission amounts " + b._id
    );
    check(!(b.payments || []).some((p) => !p.paidAt || p.amount < 0), "Review payments " + b._id);
    counts.admissions++;
  }
  counts.legacyFines = await Issue.countDocuments({
    status: "returned",
    fine: { $gt: 0 },
    paidPaise: { $exists: false },
  });
  if (!apply) return counts;
  for (const model of Object.values(mongoose.models)) await model.createIndexes();
  await require("../models/SeatLock").updateOne(
    { _id: "seat-booking-change" },
    { $setOnInsert: { lockedUntil: new Date(0) } },
    { upsert: true }
  );
  for await (const row of Book.find(legacy).select("_id").lean().cursor()) {
    await transaction(async () => {
      const b = await Book.findOne({ _id: row._id, ...legacy });
      if (!b) return;
      const open = await Issue.find({ book: b._id, returnDate: null }).sort({ issueDate: 1 });
      check(open.length === b.totalCopies - b.availableCopies, "Stock changed during migration");
      const copies = Array.from({ length: b.totalCopies }, (_, i) =>
        copy(i < open.length ? "Issued" : "Available")
      );
      for (const [i, loan] of open.entries())
        await Issue.updateOne({ _id: loan._id }, { $set: { copyCode: copies[i].code } });
      await Book.updateOne({ _id: b._id }, { $set: { copies } });
    });
  }
  for await (const row of Booking.find(old).select("_id").lean().cursor()) {
    await transaction(async () => {
      const b = await Booking.findOne({ _id: row._id, ...old });
      if (!b) return;
      const payments = b.payments.length
        ? b.payments
        : b.amountPaid
          ? [{ amount: b.amountPaid, paidAt: b.createdAt, paymentMethod: b.paymentMethod }]
          : [];
      for (const [index, p] of payments.entries()) {
        const source = b.id + "-" + index;
        if (!p.amount) continue;
        await Transaction.updateOne(
          { source },
          {
            $setOnInsert: {
              source,
              receipt: "L-" + source,
              member: b.member,
              booking: b._id,
              at: p.paidAt,
              amount: cents(p.amount),
              locker: cents(p.lockerAmount || 0),
              category: "Membership fees",
              title: b.memberId + " · Chair " + b.chairNo,
              type: "Income",
              actor: "Migration",
              method: p.paymentMethod || "Unknown",
            },
          },
          { upsert: true }
        );
      }
      const chargePaise = cents(b.price + b.lockerPrice),
        paidPaise = cents(b.amountPaid);
      await Booking.updateOne(
        { _id: b._id },
        {
          $set: {
            chargePaise,
            paidPaise,
            lockerDue: Math.max(0, Math.min(cents(b.lockerPrice), chargePaise - paidPaise)),
            paymentStatus: paidPaise >= chargePaise ? "paid" : "pending",
          },
        },
        { timestamps: false }
      );
    });
  }
  for await (const e of Entry.find({ member: { $exists: false } })
    .lean()
    .cursor()) {
    const b = await Booking.findById(e.booking);
    await Entry.updateOne({ _id: e._id }, { $set: { member: b.member } });
  }
  return counts;
}
if (require.main === module) {
  const apply = process.argv.includes("--apply") && !process.argv.includes("--dry-run");
  const main = async () => {
    check(process.env.MONGO_URI, "Set MONGO_URI first");
    await mongoose.connect(process.env.MONGO_URI);
    console.log(apply ? "Applied" : "Dry run", await migrate(apply));
  };
  main()
    .catch((e) => {
      console.error(
        e.publicMessage || "Migration failed. Check connectivity, replica set and unique indexes."
      );
      process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
}
module.exports = migrate;
