const SeatBooking = require("../models/SeatBooking");
const SeatLock = require("../models/SeatLock");
const { day, time, date, iso, addDays, minutes } = require("./dates");
const { check, str, integer, transaction } = require("./common");
const current = { status: { $in: ["active", "paused"] } };
function todayDate(settings) {
  return date(day(new Date(), settings.timeZone));
}
function currentLibraryTime(settings) {
  return time(new Date(), settings.timeZone);
}
function addMonth(date, months = 1) {
  const copy = new Date(date);
  const day = copy.getUTCDate();
  copy.setUTCDate(1);
  copy.setUTCMonth(copy.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(copy.getUTCFullYear(), copy.getUTCMonth() + 1, 0)).getUTCDate();
  copy.setUTCDate(Math.min(day, lastDay));
  return copy;
}

function endTime(start, hours) {
  const value = minutes(start);
  const total = (value + Math.round(hours * 60)) % 1440;
  return String(Math.floor(total / 60)).padStart(2, "0") + ":" + String(total % 60).padStart(2, "0");
}

function containsTime(start, end, time) {
  const a = minutes(start);
  const b = minutes(end);
  const now = minutes(time);
  if (a === null || b === null || now === null) return false;
  return b <= a ? now >= a || now < b : now >= a && now < b;
}

function wrapsMidnight(start, end) {
  return minutes(end) <= minutes(start);
}

function bookingOverlap(existing, chairNo, startTime, endTimeValue, startDate, endDate) {
  if (existing.chairNo !== chairNo) return false;
  // Compare start days as well as clock times. A single night shift spills
  // into the next date, never into the morning before it starts.
  const a = minutes(existing.startTime);
  const b = minutes(startTime);
  const aEnd =
    minutes(existing.endTime) + (wrapsMidnight(existing.startTime, existing.endTime) ? 1440 : 0);
  const bEnd = minutes(endTimeValue) + (wrapsMidnight(startTime, endTimeValue) ? 1440 : 0);
  for (const offset of [-1, 0, 1]) {
    if (addDays(existing.startDate, offset) > endDate || addDays(existing.endDate, offset) < startDate)
      continue;
    if (a < bEnd + offset * 1440 && b + offset * 1440 < aEnd) return true;
  }
  return false;
}

function periodEnd(start, period) {
  if (period === "Daily") return start;
  if (period === "Weekly") return addDays(start, 6);
  const months = { Monthly: 1, Quarterly: 3, Annual: 12 }[period];
  const end = addMonth(start, months);
  return end.getUTCDate() === start.getUTCDate() ? addDays(end, -1) : end;
}
function checkHours(settings, start, duration) {
  const opening = minutes(settings.opening),
    closing = minutes(settings.closing);
  check(
    opening === closing ||
      ((start - opening + 1440) % 1440) + duration <= (closing - opening + 1440) % 1440,
    "Outside library hours"
  );
}
function slot(settings, input) {
  const plan = settings.plans.find((p) => p.key === input.planType);
  check(plan, "Choose a valid plan");
  const startTime = str(input.startTime || plan.start, 5, true);
  const startDate = input.startDate ? date(input.startDate) : todayDate(settings);
  const start = minutes(startTime);
  const duration = input.endTime
    ? (minutes(input.endTime) - start + 1440) % 1440 || 1440
    : Math.round(plan.hours * 60);
  checkHours(settings, start, duration);
  check(!settings.holidays.includes(iso(startDate)), "The library is closed on this date");
  return {
    planType: plan.key,
    planHours: duration / 60,
    price: plan.pricePaise / 100,
    startDate,
    endDate: periodEnd(startDate, plan.period),
    startTime,
    endTime: endTime(startTime, duration / 60),
  };
}
function seatInfo(s, n) {
  return s.seats.find((item) => item.no === n) || { no: n };
}
function seatWrite(work) {
  // Write the same guard before reading availability so concurrent transactions retry with a fresh snapshot.
  return transaction(async () => {
    await SeatLock.updateOne(
      { _id: "seat-booking-change" },
      { $inc: { revision: 1 }, $set: { lockedUntil: new Date() } },
      { upsert: true }
    );
    return work();
  });
}
async function refreshBookings(s) {
  const today = todayDate(s);
  const clock = currentLibraryTime(s);
  await SeatBooking.updateMany(
    {
      status: "paused",
      $expr: { $lte: [{ $add: ["$pauseStart", { $multiply: ["$pauseDays", 86400000] }] }, today] },
    },
    { status: "active", pauseStart: null, pauseDays: 0 }
  );
  await SeatBooking.updateMany(
    {
      ...current,
      endDate: { $lt: today },
      $or: [
        { endDate: { $lt: addDays(today, -1) } },
        { $expr: { $gt: ["$endTime", "$startTime"] } },
        { endTime: { $lte: clock } },
      ],
    },
    { status: "expired" }
  );
}
function covers(b, d, t) {
  if (!wrapsMidnight(b.startTime, b.endTime))
    return b.startDate <= d && b.endDate >= d && containsTime(b.startTime, b.endTime, t);
  const origin = t < b.endTime ? addDays(d, -1) : d;
  return origin >= b.startDate && origin <= b.endDate && containsTime(b.startTime, b.endTime, t);
}
async function freeChairs(s, b) {
  const found = await SeatBooking.find({
    ...current,
    startDate: { $lte: addDays(b.endDate, 1) },
    endDate: { $gte: addDays(b.startDate, -1) },
  })
    .select("startTime endTime startDate endDate chairNo")
    .lean();
  const busy = new Set(
    found
      .filter((x) => bookingOverlap(x, x.chairNo, b.startTime, b.endTime, b.startDate, b.endDate))
      .map((x) => x.chairNo)
  );
  return Array.from({ length: s.capacity }, (_, i) => i + 1).filter(
    (n) => !busy.has(n) && !seatInfo(s, n).status
  );
}
async function validateSeat(s, b) {
  const chairNo = integer(b.chairNo, 1, s.capacity);
  checkHours(s, minutes(b.startTime), Math.round(b.planHours * 60));
  check(!seatInfo(s, chairNo).status, "Seat is unavailable", 409);
  const others = { ...current, _id: { $ne: b._id } };
  const bookings = await SeatBooking.find({
    ...others,
    chairNo,
    startDate: { $lte: addDays(b.endDate, 1) },
    endDate: { $gte: addDays(b.startDate, -1) },
  });
  check(
    !bookings.some((x) => bookingOverlap(x, chairNo, b.startTime, b.endTime, b.startDate, b.endDate)),
    "Seat already booked for these times",
    409
  );
  check(
    !(await SeatBooking.exists({ ...others, member: b.member })),
    "Member already has an admission",
    409
  );
  if (b.lockerNo)
    check(
      !(await SeatBooking.exists({ ...others, lockerNo: b.lockerNo })),
      "Locker already allocated",
      409
    );
}
module.exports = {
  current,
  slot,
  covers,
  bookingOverlap,
  seatInfo,
  seatWrite,
  validateSeat,
  periodEnd,
  endTime,
  minutes,
  refreshBookings,
  todayDate,
  currentLibraryTime,
  freeChairs,
};
