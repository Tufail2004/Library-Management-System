const Booking = require("../models/SeatBooking");
const Entry = require("../models/SeatEntry");
const Waiting = require("../models/WaitingList");
const Member = require("../models/Member");
const { audit, settingsForLibrary } = require("../models/Operations");
const { memberNumber } = require("./memberRoutes");
const {
  check,
  found,
  admin,
  str,
  integer,
  router,
  search,
  list,
  paise,
  transaction,
} = require("../services/common");
const {
  current,
  slot,
  covers,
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
} = require("../services/seats");
const { iso, day, date, addDays, instant, range } = require("../services/dates");
const { collect, bookingAmounts } = require("../services/money");
const { visible, eligible } = require("../services/inventory");
const r = router();
async function map(s, d = todayDate(s), t = currentLibraryTime(s)) {
  minutes(t);
  const [bookings, entries] = await Promise.all([
    Booking.find({
      ...current,
      startDate: { $lte: d },
      endDate: { $gte: addDays(d, -1) },
    })
      .select("-payments -history")
      .lean(),
    Entry.find({
      exitTime: null,
      entryTime: { $gte: new Date(Date.now() - 86400000) },
    })
      .select("-corrections")
      .lean(),
  ]);
  const slots = new Map(bookings.filter((b) => covers(b, d, t)).map((b) => [b.chairNo, b]));
  const chairs = [];
  const closed =
    s.holidays.includes(iso(d)) ||
    (minutes(t) - minutes(s.opening) + 1440) % 1440 >=
      ((minutes(s.closing) - minutes(s.opening) + 1440) % 1440 || 1440);
  const bySeat = new Map(entries.map((e) => [e.chairNo, []]));
  for (const entry of entries) bySeat.get(entry.chairNo).push(entry);
  for (let chairNo = 1; chairNo <= s.capacity; chairNo++) {
    const config = seatInfo(s, chairNo);
    const booking = slots.get(chairNo);
    const status = closed
      ? "Unavailable"
      : config.status ||
        (booking?.status === "paused" ? "Reserved" : booking ? "Occupied" : "Available");
    chairs.push({ ...config, chairNo, status, booking, present: bySeat.get(chairNo) || [] });
  }
  const count = (status) => chairs.filter((c) => c.status === status).length;
  return {
    chairs,
    totalChairs: s.capacity,
    bookedNow: count("Occupied"),
    reserved: count("Reserved"),
    freeNow: count("Available"),
    sittingNow: entries.length,
    notices: [],
  };
}
r.get("/map", async ({ settings: s, query: q }) => {
  await refreshBookings(s);
  return map(s, q.date ? date(q.date) : undefined, q.time || undefined);
});
r.get("/available", async ({ settings: s, query: q }) => {
  await refreshBookings(s);
  const b = slot(s, q);
  return { ...b, freeChairs: await freeChairs(s, b) };
});
r.get("/bookings", async ({ settings: s, query: q }) => {
  await refreshBookings(s);
  const d = todayDate(s);
  const filter = { ...search(q.q, ["memberName", "memberId", "lockerNo"]) };
  if (q.q && /^\d+$/.test(q.q)) filter.$or.push({ chairNo: Number(q.q) });
  switch (q.filter) {
    case "all":
      break;
    case "pending":
      Object.assign(filter, { paymentStatus: "pending", status: { $ne: "cancelled" } });
      break;
    case "soon":
      Object.assign(filter, { status: "active", endDate: { $gte: d, $lte: addDays(d, 3) } });
      break;
    case "trial":
      filter.planType = "trial";
      break;
    case "lockers":
      Object.assign(filter, current, { lockerNo: { $gt: "" } });
      break;
    case "active":
      Object.assign(filter, { status: "active", startDate: { $lte: d } });
      break;
    case "paused":
    case "expired":
    case "cancelled":
      filter.status = q.filter;
      break;
    default:
      Object.assign(filter, current);
  }
  return list(Booking, filter, q, ["endDate", "memberName", "chairNo"], "-payments -history");
});
r.get("/bookings/:id", async (req) => found(await Booking.findById(req.params.id)));
async function admissionMember(req, s) {
  const { newMember, member } = req.body;
  if (newMember?.name) {
    const doc = await Member.create({
      name: str(newMember.name, 120, true),
      phone: str(newMember.phone, 30),
      memberId: memberNumber(),
    });
    await audit(req, "Member registered", doc.id);
    return doc;
  }
  const key = str(member, 80, true);
  const doc = found(
    await Member.findOneAndUpdate(
      { ...visible, ...(/^[a-f\d]{24}$/i.test(key) ? { _id: key } : { memberId: key }) },
      { $inc: { changes: 1 } }
    ),
    "Choose a member"
  );
  eligible(doc, s);
  return doc;
}
r.post("/bookings", (req) =>
  seatWrite(async () => {
    const s = await settingsForLibrary();
    await refreshBookings(s);
    const b = req.body;
    const member = await admissionMember(req, s);
    const lockerNo = b.lockerNo ? String(integer(b.lockerNo, 1, s.lockers)) : "";
    const booking = new Booking({
      ...slot(s, b),
      member: member._id,
      memberId: member.memberId,
      memberName: member.name,
      chairNo: integer(b.chairNo, 1, s.capacity),
      lockerNo,
      lockerPrice: lockerNo ? s.lockerPaise / 100 : 0,
      createdBy: req.user._id,
    });
    await validateSeat(s, booking);
    booking.discountPaise = paise(b.discount || 0);
    booking.chargePaise = paise(booking.price) + paise(booking.lockerPrice) - booking.discountPaise;
    check(booking.chargePaise >= 0, "Discount exceeds price");
    booking.lockerDue = Math.min(booking.chargePaise, paise(booking.lockerPrice));
    booking.paidPaise = 0;
    if (!booking.chargePaise) booking.paymentStatus = "paid";
    if (paise(b.amountPaid || 0) > 0) await collect(req, booking, b.amountPaid, b.paymentMethod);
    booking.history.push({
      action: "Admission",
      charge: booking.chargePaise,
      endDate: booking.endDate,
      chairNo: booking.chairNo,
    });
    if (b.waiting)
      found(
        await Waiting.findOneAndUpdate({ _id: str(b.waiting), status: "waiting" }, { status: "seated" })
      );
    await booking.save();
    await audit(req, "Seat admission", booking.id);
    return booking;
  })
);
async function change(req, action) {
  const s = await settingsForLibrary();
  await refreshBookings(s);
  const d = todayDate(s);
  const b = found(await Booking.findById(req.params.id));
  check(
    b.status !== "cancelled" && (b.status !== "expired" || action === "renew" || action === "payment"),
    "Admission closed",
    409
  );
  const history = { action, chairNo: b.chairNo, startTime: b.startTime, endDate: b.endDate };
  let receipt;
  if (action === "payment") receipt = await collect(req, b, req.body.amount, req.body.paymentMethod);
  if (action === "cancel") b.status = "cancelled";
  if (action === "renew") {
    check(b.status !== "paused", "Resume the admission before renewal");
    eligible(found(await Member.findById(b.member)), s);
    const plan = found(
      s.plans.find((p) => p.key === b.planType),
      "Restore this plan before renewal"
    );
    const start = b.endDate < d ? d : addDays(b.endDate, 1);
    if (b.endDate < d) b.startDate = start;
    b.endDate = periodEnd(start, plan.period);
    b.status = "active";
    const locker = b.lockerNo ? s.lockerPaise : 0;
    history.charge = plan.pricePaise + locker;
    b.chargePaise = bookingAmounts(b).charge + history.charge;
    b.lockerDue = (b.lockerDue || 0) + locker;
    b.paymentStatus = bookingAmounts(b).balance ? "pending" : "paid";
  }
  if (action === "pause") {
    check(b.status === "active" && b.startDate <= d, "Choose an active admission");
    b.pauseDays = integer(req.body.days, 1, 365);
    b.pauseStart = d;
    b.endDate = addDays(b.endDate, b.pauseDays);
    b.status = "paused";
  }
  if (action === "resume") {
    check(b.status === "paused", "Admission is not paused");
    b.endDate = addDays(
      b.endDate,
      -Math.max(0, b.pauseDays - Math.floor((d - b.pauseStart) / 86400000))
    );
    b.pauseDays = 0;
    b.pauseStart = null;
    b.status = "active";
  }
  if (action === "transfer") {
    check(b.status === "active", "Choose an active admission");
    b.chairNo = integer(req.body.chairNo ?? b.chairNo, 1, s.capacity);
    b.startTime = str(req.body.startTime || b.startTime, 5);
    minutes(b.startTime);
    b.endTime = endTime(b.startTime, b.planHours);
  }
  if (["pause", "transfer", "cancel"].includes(action))
    check(
      !(await Entry.exists({ booking: b._id, exitTime: null })),
      "Check out before changing the admission",
      409
    );
  if (!["payment", "cancel"].includes(action)) await validateSeat(s, b);
  b.history.push(history);
  await b.save();
  await audit(req, "Admission " + action, b.id);
  if (action === "cancel")
    return {
      booking: b,
      waitingNotice: (await Waiting.exists({ wantedStartTime: b.startTime, status: "waiting" }))
        ? "Check the waiting list for this shift."
        : "",
    };
  return { ...b.toObject(), receipt };
}
for (const action of ["payment", "renew", "pause", "resume", "cancel"])
  r.post("/bookings/:id/" + action, (req) => seatWrite(() => change(req, action)));
r.put("/bookings/:id", (req) => seatWrite(() => change(req, "transfer")));
async function attendance(req) {
  const s = await settingsForLibrary();
  await refreshBookings(s);
  const d = todayDate(s);
  const { bookingId, code, mode } = req.body;
  const lookup = code ? str(code, 150, true) : "";
  const member = lookup
    ? found(
        await Member.findOne(
          lookup.startsWith("LIBMS:MEMBER:") ? { _id: lookup.split(":")[2] } : { memberId: lookup }
        )
      )
    : null;
  if (mode === "exit") {
    check(member, "Scan a member card");
    return leave(req, { member: member._id });
  }
  const b = found(
    await Booking.findOne({
      ...(member ? { member: member._id } : { _id: str(bookingId, 24, true) }),
      status: "active",
    }),
    "No active admission"
  );
  const outside = !covers(b, d, currentLibraryTime(s));
  check(
    b.startDate <= d && (b.endDate >= d || !outside) && !s.holidays.includes(iso(d)),
    "Admission is not valid today"
  );
  check(
    !(await Entry.exists({ member: b.member, exitTime: null })),
    "Already checked in. Close any forgotten entry first.",
    409
  );
  const entry = await Entry.create({
    member: b.member,
    booking: b._id,
    memberName: b.memberName,
    chairNo: b.chairNo,
    date: d,
    outsideBookedTime: outside,
  });
  await audit(req, "Check-in", entry.id);
  return { entry, warning: outside ? "Outside booked time" : "" };
}
async function leave(req, filter) {
  const entry = found(
    await Entry.findOneAndUpdate(
      { ...filter, exitTime: null },
      { exitTime: new Date() },
      { new: true }
    ),
    "Open check-in not found"
  );
  await audit(req, "Check-out", entry.id);
  return entry;
}
r.post("/entries/start", (req) => seatWrite(() => attendance(req)));
r.post("/entries/:id/leave", (req) => transaction(() => leave(req, { _id: req.params.id })));
r.put("/entries/:id", (req) =>
  transaction(async () => {
    admin(req);
    const e = found(await Entry.findById(req.params.id));
    const b = req.body;
    e.corrections.push({
      actor: req.user._id,
      at: new Date(),
      reason: str(b.reason, 200, true),
      previousEntry: e.entryTime,
      previousExit: e.exitTime,
    });
    const parse = (v) => instant(v.slice(0, 10), req.settings.timeZone, v.slice(11));
    const start = parse(str(b.start, 16, true)),
      end = parse(str(b.end, 16, true));
    check(start < end && end <= new Date(), "Check entry and exit times");
    check(
      !(await Entry.exists({
        _id: { $ne: e._id },
        member: e.member,
        entryTime: { $lt: end },
        $or: [{ exitTime: null }, { exitTime: { $gt: start } }],
      })),
      "Overlapping attendance"
    );
    e.entryTime = start;
    e.exitTime = end;
    e.date = date(day(start, req.settings.timeZone));
    await e.save();
    await audit(req, "Attendance corrected", e.id);
    return e;
  })
);
r.get("/sitting", (req) => list(Entry, { exitTime: null }, req.query, ["entryTime"]));
r.get("/entries", (req) =>
  list(Entry, { entryTime: range(req.query, req.settings.timeZone) }, req.query, ["entryTime"])
);
r.get("/entries/:memberId", async (req) => {
  const m = found(await Member.findOne({ memberId: req.params.memberId }));
  return list(Entry, { member: m._id }, req.query, ["entryTime"], "-corrections");
});
r.get("/waiting", (req) =>
  list(
    Waiting,
    { status: "waiting", ...search(req.query.q, ["name", "phone", "planType"]) },
    req.query,
    ["addedDate"]
  )
);
r.post("/waiting", async (req) => {
  const b = req.body;
  minutes(b.wantedStartTime);
  check(req.settings.plans.some((p) => p.key === b.planType));
  return Waiting.create({
    name: str(b.name, 120, true),
    phone: str(b.phone, 30),
    planType: b.planType,
    wantedStartTime: b.wantedStartTime,
  });
});
r.delete("/waiting/:id", async (req) =>
  found(await Waiting.findByIdAndUpdate(req.params.id, { status: "removed" }, { new: true }))
);
r.get("/summary", (req) => require("../services/summary").seatSummary(req));
r.get("/reports", (req) => require("../services/summary").seatReport(req));
module.exports = r;
module.exports.map = map;
