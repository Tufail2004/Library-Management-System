const express = require("express");
const SeatBooking = require("../models/SeatBooking");
const SeatEntry = require("../models/SeatEntry");
const WaitingList = require("../models/WaitingList");
const SeatLock = require("../models/SeatLock");
const Member = require("../models/Member");
const protect = require("../middleware/auth");

const router = express.Router();
const plans = {
  "4hour": { hours: 4, price: 500 },
  "8hour": { hours: 8, price: 800 },
  trial: { hours: 4, price: 50 }
};
const seatNotices = [];

function todayDate() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit"
  }).formatToParts(new Date());
  const values = {};
  parts.forEach(function (part) { values[part.type] = part.value; });
  return new Date(values.year + "-" + values.month + "-" + values.day + "T00:00:00.000Z");
}

function currentLibraryTime() {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  }).formatToParts(new Date());
  const values = {};
  parts.forEach(function (part) { values[part.type] = part.value; });
  return values.hour + ":" + values.minute;
}

function readDate(value) {
  if (!value) return null;
  const day = String(value).slice(0, 10);
  const date = new Date(day + "T00:00:00.000Z");
  return isNaN(date.getTime()) ? null : date;
}

function addDays(date, days) {
  const copy = new Date(date);
  copy.setUTCDate(copy.getUTCDate() + days);
  return copy;
}

function addMonth(date) {
  const copy = new Date(date);
  const day = copy.getUTCDate();
  copy.setUTCDate(1);
  copy.setUTCMonth(copy.getUTCMonth() + 1);
  const lastDay = new Date(Date.UTC(copy.getUTCFullYear(), copy.getUTCMonth() + 1, 0)).getUTCDate();
  copy.setUTCDate(Math.min(day, lastDay));
  return copy;
}

function timeMinutes(value) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value || "")) return null;
  const parts = value.split(":");
  return Number(parts[0]) * 60 + Number(parts[1]);
}

function endTime(start, hours) {
  const value = timeMinutes(start);
  const total = (value + hours * 60) % 1440;
  return String(Math.floor(total / 60)).padStart(2, "0") + ":" + String(total % 60).padStart(2, "0");
}

function timeOverlap(startA, endA, startB, endB) {
  const a = timeMinutes(startA);
  const b = timeMinutes(startB);
  if (a === null || b === null) return false;
  let ae = timeMinutes(endA);
  let be = timeMinutes(endB);
  if (ae <= a) ae += 1440;
  if (be <= b) be += 1440;
  for (const shift of [-1440, 0, 1440]) {
    if (a < be + shift && b + shift < ae) return true;
  }
  return false;
}

function containsTime(start, end, time) {
  const a = timeMinutes(start);
  const b = timeMinutes(end);
  const now = timeMinutes(time);
  if (a === null || b === null || now === null) return false;
  return b <= a ? now >= a || now < b : now >= a && now < b;
}

function dayDifference(left, right) {
  return Math.round((left - right) / 86400000);
}

function wrapsMidnight(start, end) {
  return timeMinutes(end) <= timeMinutes(start);
}

function bookingOverlap(existing, chairNo, startTime, endTimeValue, startDate, endDate) {
  if (existing.chairNo !== chairNo) return false;
  const startGap = dayDifference(startDate, existing.endDate);
  const endGap = dayDifference(existing.startDate, endDate);
  if (startGap <= 0 && endGap <= 0) {
    return timeOverlap(startTime, endTimeValue, existing.startTime, existing.endTime);
  }
  if (startGap === 1 && wrapsMidnight(existing.startTime, existing.endTime)) {
    return timeMinutes(startTime) < timeMinutes(existing.endTime);
  }
  if (endGap === 1 && wrapsMidnight(startTime, endTimeValue)) {
    return timeMinutes(existing.startTime) < timeMinutes(endTimeValue);
  }
  return false;
}

function formatTime(value) {
  const parts = value.split(":");
  const hour = Number(parts[0]);
  const suffix = hour >= 12 ? "PM" : "AM";
  const shown = hour % 12 || 12;
  return shown + (parts[1] === "00" ? "" : ":" + parts[1]) + " " + suffix;
}

function timeLabel(start, end) {
  return formatTime(start) + " to " + formatTime(end);
}

async function withSeatLock(work) {
  const key = "seat-booking-change";
  await SeatLock.findOneAndUpdate(
    { _id: key },
    { $setOnInsert: { lockedUntil: new Date(0) } },
    { upsert: true, new: true }
  ).catch(function () { return null; });
  let lock = null;
  const stopWaiting = Date.now() + 5000;
  while (!lock && Date.now() < stopWaiting) {
    lock = await SeatLock.findOneAndUpdate(
      { _id: key, lockedUntil: { $lt: new Date() } },
      { $set: { lockedUntil: new Date(Date.now() + 120000) } },
      { new: true }
    );
    if (!lock) await new Promise(function (resolve) { setTimeout(resolve, 100); });
  }
  if (!lock) {
    const error = new Error("Seat booking is busy. Please try again.");
    error.status = 409;
    throw error;
  }
  try {
    return await work();
  } finally {
    await SeatLock.updateOne({ _id: key }, { $set: { lockedUntil: new Date(0) } });
  }
}

async function refreshBookings() {
  const today = todayDate();
  const clock = currentLibraryTime();
  const expired = await SeatBooking.find({ status: { $in: ["active", "paused"] }, endDate: { $lt: today } });
  for (const oldBooking of expired) {
    const isLastNight = dayDifference(today, oldBooking.endDate) === 1 &&
      wrapsMidnight(oldBooking.startTime, oldBooking.endTime) &&
      timeMinutes(clock) < timeMinutes(oldBooking.endTime);
    if (isLastNight) continue;
    const booking = await SeatBooking.findOneAndUpdate(
      { _id: oldBooking._id, status: { $in: ["active", "paused"] }, endDate: { $lt: today } },
      { $set: { status: "expired" } },
      { new: true }
    );
    if (!booking) continue;
    const notice = await findWaitingNotice(booking.startTime);
    if (notice) seatNotices.push(notice);
  }
  const paused = await SeatBooking.find({ status: "paused", pauseStart: { $ne: null } });
  for (const booking of paused) {
    const resumeDate = addDays(booking.pauseStart, booking.pauseDays || 0);
    if (resumeDate <= today) {
      booking.status = "active";
      booking.pauseStart = null;
      booking.pauseDays = 0;
      await booking.save();
    }
  }
}

async function conflicts(chairNo, startTime, endTimeValue, startDate, endDate, skipId) {
  const query = {
    chairNo: chairNo,
    status: { $in: ["active", "paused"] },
    startDate: { $lte: addDays(endDate, 1) },
    endDate: { $gte: addDays(startDate, -1) }
  };
  if (skipId) query._id = { $ne: skipId };
  const found = await SeatBooking.find(query);
  return found.find(function (booking) {
    return bookingOverlap(booking, chairNo, startTime, endTimeValue, startDate, endDate);
  }) || null;
}

async function freeChairs(startTime, endTimeValue, startDate, endDate) {
  const found = await SeatBooking.find({
    status: { $in: ["active", "paused"] },
    startDate: { $lte: addDays(endDate, 1) },
    endDate: { $gte: addDays(startDate, -1) }
  });
  const busy = found.filter(function (booking) {
    return bookingOverlap(booking, booking.chairNo, startTime, endTimeValue, startDate, endDate);
  }).map(function (booking) { return booking.chairNo; });
  const chairs = [];
  for (let chair = 1; chair <= 100; chair += 1) {
    if (busy.indexOf(chair) === -1) chairs.push(chair);
  }
  return chairs;
}

async function findWaitingNotice(startTime) {
  const waiting = await WaitingList.find({ status: "waiting", wantedStartTime: startTime }).sort({ addedDate: 1 });
  const startDate = todayDate();
  for (const item of waiting) {
    const plan = plans[item.planType];
    const endDate = item.planType === "trial" ? startDate : addMonth(startDate);
    const finish = endTime(item.wantedStartTime, plan.hours);
    const free = await freeChairs(item.wantedStartTime, finish, startDate, endDate);
    if (free.length) {
      return "Seat free for " + timeLabel(item.wantedStartTime, finish) + ". Waiting: " +
        item.name + (item.phone ? " (" + item.phone + ")" : "") + ".";
    }
  }
  return "";
}

function inDateRange(booking, date) {
  return booking.startDate <= date && booking.endDate >= date;
}

function bookingCoversTime(booking, date, time) {
  if (inDateRange(booking, date)) return containsTime(booking.startTime, booking.endTime, time);
  const previous = addDays(date, -1);
  return booking.endDate.getTime() === previous.getTime() &&
    wrapsMidnight(booking.startTime, booking.endTime) &&
    timeMinutes(time) < timeMinutes(booking.endTime);
}

async function makeMap(time, date) {
  await refreshBookings();
  const bookings = await SeatBooking.find({
    status: { $in: ["active", "paused"] },
    startDate: { $lte: date },
    endDate: { $gte: addDays(date, -1) }
  });
  const entries = await SeatEntry.find({ date: todayDate(), exitTime: null });
  const chairs = [];
  for (let chairNo = 1; chairNo <= 100; chairNo += 1) {
    const booking = bookings.find(function (item) {
      return item.chairNo === chairNo && bookingCoversTime(item, date, time);
    }) || null;
    const present = entries.filter(function (entry) { return entry.chairNo === chairNo; });
    const daysLeft = booking ? Math.ceil((booking.endDate - date) / 86400000) : null;
    chairs.push({
      chairNo: chairNo,
      booking: booking,
      present: present,
      status: !booking ? "free" : (daysLeft <= 3 ? "expiring" : "booked")
    });
  }
  const bookedNow = chairs.filter(function (chair) { return chair.booking; }).length;
  const sittingNow = chairs.reduce(function (sum, chair) { return sum + chair.present.length; }, 0);
  return { chairs: chairs, totalChairs: 100, bookedNow: bookedNow, freeNow: 100 - bookedNow, sittingNow: sittingNow, notices: seatNotices.splice(0) };
}

router.get("/map", protect, async (req, res) => {
  try {
    const date = readDate(req.query.date) || todayDate();
    const time = req.query.time || currentLibraryTime();
    if (timeMinutes(time) === null) return res.status(400).json({ message: "Choose a valid time" });
    res.json(await makeMap(time, date));
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
});

router.get("/available", protect, async (req, res) => {
  try {
    await refreshBookings();
    const plan = plans[req.query.planType];
    const startTime = req.query.startTime;
    const startDate = readDate(req.query.startDate) || todayDate();
    if (!plan || timeMinutes(startTime) === null) return res.status(400).json({ message: "Choose a plan and start time" });
    const endDate = req.query.planType === "trial" ? startDate : addMonth(startDate);
    res.json({ freeChairs: await freeChairs(startTime, endTime(startTime, plan.hours), startDate, endDate) });
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
});

router.get("/bookings", protect, async (req, res) => {
  try {
    await refreshBookings();
    const filter = {};
    if (req.query.filter === "expired") filter.status = "expired";
    else if (req.query.filter === "paused") filter.status = "paused";
    else if (req.query.filter === "active") filter.status = "active";
    else if (req.query.filter === "pending") filter.paymentStatus = "pending";
    else if (req.query.filter === "trial") filter.planType = "trial";
    else if (req.query.filter === "soon") {
      filter.status = "active";
      filter.endDate = { $gte: todayDate(), $lte: addDays(todayDate(), 3) };
    } else if (req.query.filter !== "all") filter.status = { $in: ["active", "paused"] };
    filter.status = filter.status || { $ne: "cancelled" };
    const bookings = await SeatBooking.find(filter).sort({ endDate: 1, chairNo: 1 });
    res.json(bookings);
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
});

router.post("/bookings", protect, async (req, res) => {
  try {
    await refreshBookings();
    const plan = plans[req.body.planType];
    const chairNo = Number(req.body.chairNo);
    const startTime = req.body.startTime;
    const startDate = readDate(req.body.startDate) || todayDate();
    if (!plan) return res.status(400).json({ message: "Choose a valid admission plan" });
    if (!Number.isInteger(chairNo) || chairNo < 1 || chairNo > 100) return res.status(400).json({ message: "Chair number must be from 1 to 100" });
    if (timeMinutes(startTime) === null) return res.status(400).json({ message: "Choose a valid start time" });

    let member;
    if (req.body.newMember && req.body.newMember.name) {
      if (!req.body.newMember.phone || !req.body.newMember.phone.trim()) {
        return res.status(400).json({ message: "Enter the new member's phone number" });
      }
      const count = await Member.countDocuments();
      member = new Member({
        name: req.body.newMember.name.trim(),
        phone: req.body.newMember.phone || "",
        memberId: "LIB-" + (101 + count)
      });
      await member.save();
    } else {
      member = await Member.findById(req.body.member).catch(function () { return null; });
      if (!member && req.body.member) member = await Member.findOne({ memberId: req.body.member });
    }
    if (!member) return res.status(400).json({ message: "Select a member or enter a new member name and phone" });

    const endTimeValue = endTime(startTime, plan.hours);
    const endDate = req.body.planType === "trial" ? startDate : addMonth(startDate);
    return await withSeatLock(async function () {
      const existing = await SeatBooking.findOne({
        member: member._id,
        status: { $in: ["active", "paused"] },
        endDate: { $gte: todayDate() }
      });
      if (existing) return res.status(400).json({ message: member.name + " already has an active seat booking (Chair " + existing.chairNo + ")." });

      const conflict = await conflicts(chairNo, startTime, endTimeValue, startDate, endDate);
      if (conflict) {
        const free = await freeChairs(startTime, endTimeValue, startDate, endDate);
        return res.status(409).json({
          message: "Chair " + chairNo + " is already booked from " + timeLabel(conflict.startTime, conflict.endTime) + ". Free chairs for this time: " + (free.join(", ") || "none") + "."
        });
      }

      const lockerPrice = req.body.lockerNo ? 100 : 0;
      const price = plan.price;
      const total = price + lockerPrice;
      const amountPaid = Math.max(0, Math.min(total, Number(req.body.amountPaid || 0)));
      const paymentStatus = req.body.paymentStatus === "paid" && amountPaid >= total ? "paid" : "pending";
      const lockerPaid = Math.max(0, Math.min(lockerPrice, amountPaid - price));
      const booking = new SeatBooking({
        member: member._id, memberName: member.name, memberId: member.memberId, chairNo: chairNo,
        planType: req.body.planType, planHours: plan.hours, price: price,
        lockerNo: req.body.lockerNo || "", lockerPrice: lockerPrice, amountPaid: amountPaid,
        payments: amountPaid ? [{ amount: amountPaid, lockerAmount: lockerPaid, paymentMethod: req.body.paymentMethod || "", paidAt: new Date() }] : [],
        startTime: startTime, endTime: endTimeValue, startDate: startDate, endDate: endDate,
        paymentStatus: paymentStatus, paymentMethod: req.body.paymentMethod || "",
        createdBy: req.user && req.user.id
      });
      await booking.save();
      return res.json(booking);
    });
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
});

router.post("/bookings/:id/renew", protect, async (req, res) => {
  try {
    await refreshBookings();
    return await withSeatLock(async function () {
      const booking = await SeatBooking.findById(req.params.id);
      if (!booking || booking.status === "cancelled") return res.status(404).json({ message: "Admission not found" });
      const start = booking.endDate > todayDate() ? booking.endDate : todayDate();
      const end = addMonth(start);
      const conflict = await conflicts(booking.chairNo, booking.startTime, booking.endTime, addDays(start, 1), end, booking._id);
      if (conflict) return res.status(409).json({ message: "Chair " + booking.chairNo + " is already booked from " + timeLabel(conflict.startTime, conflict.endTime) + "." });
      booking.endDate = end;
      booking.status = "active";
      booking.pauseStart = null;
      booking.pauseDays = 0;
      booking.paymentStatus = "pending";
      booking.amountPaid = 0;
      await booking.save();
      return res.json(booking);
    });
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
});

router.post("/bookings/:id/payment", protect, async (req, res) => {
  try {
    const amount = Number(req.body.amount);
    if (!Number.isFinite(amount) || amount <= 0) return res.status(400).json({ message: "Enter a payment amount greater than 0" });
    const booking = await SeatBooking.findById(req.params.id);
    if (!booking) return res.status(404).json({ message: "Admission not found" });
    const total = booking.price + booking.lockerPrice;
    const oldPaid = booking.amountPaid;
    const accepted = Math.min(amount, Math.max(0, total - oldPaid));
    booking.amountPaid = oldPaid + accepted;
    booking.paymentStatus = booking.amountPaid >= total ? "paid" : "pending";
    if (["cash", "UPI", "card"].includes(req.body.paymentMethod)) booking.paymentMethod = req.body.paymentMethod;
    const baseRemaining = Math.max(0, booking.price - oldPaid);
    const lockerAmount = Math.max(0, Math.min(booking.lockerPrice, accepted - baseRemaining));
    if (accepted > 0) booking.payments.push({ amount: accepted, lockerAmount: lockerAmount, paymentMethod: booking.paymentMethod, paidAt: new Date() });
    await booking.save();
    res.json(booking);
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
});

router.post("/bookings/:id/pause", protect, async (req, res) => {
  try {
    const days = Number(req.body.days);
    if (!Number.isInteger(days) || days < 1) return res.status(400).json({ message: "Enter at least one leave day" });
    return await withSeatLock(async function () {
      const booking = await SeatBooking.findById(req.params.id);
      if (!booking || booking.status !== "active") return res.status(400).json({ message: "Only active admissions can be paused" });
      const newEnd = addDays(booking.endDate, days);
      const conflict = await conflicts(booking.chairNo, booking.startTime, booking.endTime, addDays(booking.endDate, 1), newEnd, booking._id);
      if (conflict) return res.status(409).json({ message: "The pause would overlap another booking from " + timeLabel(conflict.startTime, conflict.endTime) + "." });
      booking.status = "paused";
      booking.pauseStart = todayDate();
      booking.pauseDays = days;
      booking.endDate = newEnd;
      await booking.save();
      return res.json(booking);
    });
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
});

router.post("/bookings/:id/resume", protect, async (req, res) => {
  try {
    return await withSeatLock(async function () {
      const booking = await SeatBooking.findById(req.params.id);
      if (!booking || booking.status !== "paused") return res.status(400).json({ message: "This admission is not paused" });
      const actualDays = Math.max(0, Math.floor((todayDate() - booking.pauseStart) / 86400000));
      const unused = Math.max(0, booking.pauseDays - actualDays);
      booking.endDate = addDays(booking.endDate, -unused);
      booking.status = booking.endDate < todayDate() ? "expired" : "active";
      booking.pauseStart = null;
      booking.pauseDays = 0;
      await booking.save();
      return res.json(booking);
    });
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
});

router.put("/bookings/:id", protect, async (req, res) => {
  try {
    return await withSeatLock(async function () {
      const booking = await SeatBooking.findById(req.params.id);
      if (!booking || booking.status !== "active") return res.status(400).json({ message: "Only active admissions can be changed" });
      const chairNo = req.body.chairNo === undefined ? booking.chairNo : Number(req.body.chairNo);
      const startTime = req.body.startTime || booking.startTime;
      if (!Number.isInteger(chairNo) || chairNo < 1 || chairNo > 100) return res.status(400).json({ message: "Chair number must be from 1 to 100" });
      if (timeMinutes(startTime) === null) return res.status(400).json({ message: "Choose a valid start time" });
      const newEndTime = endTime(startTime, booking.planHours);
      const conflict = await conflicts(chairNo, startTime, newEndTime, booking.startDate, booking.endDate, booking._id);
      if (conflict) {
        const free = await freeChairs(startTime, newEndTime, booking.startDate, booking.endDate);
        return res.status(409).json({ message: "Chair " + chairNo + " is already booked from " + timeLabel(conflict.startTime, conflict.endTime) + ". Free chairs for this time: " + (free.join(", ") || "none") + "." });
      }
      booking.chairNo = chairNo;
      booking.startTime = startTime;
      booking.endTime = newEndTime;
      await booking.save();
      return res.json(booking);
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post("/bookings/:id/cancel", protect, async (req, res) => {
  try {
    return await withSeatLock(async function () {
      const booking = await SeatBooking.findById(req.params.id);
      if (!booking || ["cancelled", "expired"].indexOf(booking.status) !== -1) return res.status(404).json({ message: "Active admission not found" });
      booking.status = "cancelled";
      await booking.save();
      return res.json({ booking: booking, waitingNotice: await findWaitingNotice(booking.startTime) });
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post("/entries/start", protect, async (req, res) => {
  try {
    await refreshBookings();
    const booking = await SeatBooking.findById(req.body.bookingId);
    if (!booking || !["active", "paused"].includes(booking.status)) return res.status(404).json({ message: "Active admission not found" });
    const now = new Date();
    const date = todayDate();
    const nowTime = currentLibraryTime();
    const outside = !bookingCoversTime(booking, date, nowTime);
    const existing = await SeatEntry.findOne({ booking: booking._id, exitTime: null });
    if (existing) return res.status(400).json({ message: "This student is already marked present" });
    const entry = new SeatEntry({ booking: booking._id, memberName: booking.memberName, chairNo: booking.chairNo, date: date, entryTime: now, outsideBookedTime: outside });
    await entry.save();
    res.json({ entry: entry, warning: outside ? "Outside booked time" : "" });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post("/entries/:id/leave", protect, async (req, res) => {
  try {
    const entry = await SeatEntry.findOneAndUpdate(
      { _id: req.params.id, exitTime: null },
      { $set: { exitTime: new Date() } },
      { new: true }
    );
    if (!entry) return res.status(404).json({ message: "Open entry not found" });
    res.json(entry);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get("/sitting", protect, async (req, res) => {
  try {
    const entries = await SeatEntry.find({ date: todayDate(), exitTime: null }).sort({ entryTime: 1 });
    res.json(entries);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get("/entries/:memberId", protect, async (req, res) => {
  try {
    const bookings = await SeatBooking.find({ memberId: req.params.memberId }).select("_id");
    const entries = await SeatEntry.find({ booking: { $in: bookings.map(function (item) { return item._id; }) } }).sort({ entryTime: -1 }).limit(100);
    res.json(entries);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get("/waiting", protect, async (req, res) => {
  try {
    res.json(await WaitingList.find({ status: "waiting" }).sort({ addedDate: 1 }));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post("/waiting", protect, async (req, res) => {
  try {
    if (!req.body.name || !plans[req.body.planType] || timeMinutes(req.body.wantedStartTime) === null) {
      return res.status(400).json({ message: "Enter a name, plan, and valid start time" });
    }
    const waiting = new WaitingList({
      name: req.body.name.trim(), phone: req.body.phone || "", planType: req.body.planType,
      wantedStartTime: req.body.wantedStartTime
    });
    await waiting.save();
    res.json(waiting);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.delete("/waiting/:id", protect, async (req, res) => {
  try {
    const waiting = await WaitingList.findByIdAndUpdate(req.params.id, { $set: { status: "removed" } }, { new: true });
    if (!waiting) return res.status(404).json({ message: "Waiting list entry not found" });
    res.json(waiting);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get("/reports", protect, async (req, res) => {
  try {
    await refreshBookings();
    const now = todayDate();
    const thisMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const lastMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
    const nextMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
    const bookings = await SeatBooking.find({ status: { $ne: "cancelled" } });
    const payments = [];
    bookings.forEach(function (booking) {
      if (booking.payments && booking.payments.length) {
        booking.payments.forEach(function (payment) { payments.push(payment); });
      } else if (booking.amountPaid > 0) {
        payments.push({ amount: booking.amountPaid, lockerAmount: 0, paidAt: booking.createdAt });
      }
    });
    const monthPaid = payments.filter(function (payment) { return payment.paidAt >= thisMonth && payment.paidAt < nextMonth; });
    const lastPaid = payments.filter(function (payment) { return payment.paidAt >= lastMonth && payment.paidAt < thisMonth; });
    const active = bookings.filter(function (b) { return ["active", "paused"].includes(b.status); });
    const hours = {};
    for (let h = 0; h < 24; h += 1) hours[String(h).padStart(2, "0") + ":00"] = 0;
    active.forEach(function (booking) {
      const start = timeMinutes(booking.startTime);
      for (let h = 0; h < booking.planHours; h += 1) {
        const slot = Math.floor(((start + h * 60) % 1440) / 60);
        const key = String(slot).padStart(2, "0") + ":00";
        hours[key] += 1;
      }
    });
    res.json({
      thisMonthIncome: monthPaid.reduce(function (sum, payment) { return sum + payment.amount; }, 0),
      lastMonthIncome: lastPaid.reduce(function (sum, payment) { return sum + payment.amount; }, 0),
      pendingTotal: bookings.reduce(function (sum, b) { return sum + Math.max(0, b.price + b.lockerPrice - b.amountPaid); }, 0),
      lockerIncome: monthPaid.reduce(function (sum, payment) { return sum + (payment.lockerAmount || 0); }, 0),
      fourHourCount: active.filter(function (b) { return b.planType === "4hour"; }).length,
      eightHourCount: active.filter(function (b) { return b.planType === "8hour"; }).length,
      trialToday: active.filter(function (b) { return b.planType === "trial" && b.startDate.getTime() === now.getTime(); }).length,
      busyTimes: Object.keys(hours).map(function (time) { return { time: time, count: hours[time] }; }).sort(function (a, b) { return b.count - a.count; }).slice(0, 5)
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get("/summary", protect, async (req, res) => {
  try {
    await refreshBookings();
    const today = todayDate();
    const active = await SeatBooking.find({ status: { $in: ["active", "paused"] }, startDate: { $lte: today }, endDate: { $gte: addDays(today, -1) } });
    const sitting = await SeatEntry.countDocuments({ date: today, exitTime: null });
    const expiring = await SeatBooking.find({ status: "active", endDate: { $gte: today, $lte: addDays(today, 3) } }).sort({ endDate: 1 });
    const monthStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
    const thisMonthIncome = await SeatBooking.aggregate([
      { $match: { createdAt: { $gte: monthStart }, status: { $ne: "cancelled" } } },
      { $group: { _id: null, total: { $sum: "$amountPaid" } } }
    ]);
    const clock = currentLibraryTime();
    const booked = new Set(active.filter(function (b) { return bookingCoversTime(b, today, clock); }).map(function (b) { return b.chairNo; }));
    const all = await SeatBooking.find({ status: { $ne: "cancelled" } });
    const pending = all.reduce(function (sum, b) { return sum + Math.max(0, b.price + b.lockerPrice - b.amountPaid); }, 0);
    res.json({
      totalAdmissions: active.length,
      chairsBookedNow: booked.size,
      chairsFreeNow: 100 - booked.size,
      sittingNow: sitting,
      thisMonthIncome: thisMonthIncome.length ? thisMonthIncome[0].total : 0,
      pendingTotal: pending,
      expiringSoon: expiring
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
