const User = require("../models/User");
const Booking = require("../models/SeatBooking");
const { Settings, Audit, audit } = require("../models/Operations");
const { account } = require("../services/accounts");
const { seatWrite, current } = require("../services/seats");
const { date, minutes } = require("../services/dates");
const {
  check,
  str,
  integer,
  router,
  found,
  list,
  search,
  transaction,
} = require("../services/common");
const r = router();
function validate(b) {
  const data = {};
  for (const [key, min, max] of [
    ["days", 1, 365],
    ["maxBooks", 1, 100],
    ["renewals", 0, 100],
    ["holdDays", 1, 90],
    ["finePaise", 0, 10000000],
    ["capacity", 1, 2000],
    ["lockers", 0, 5000],
    ["lockerPaise", 0, 100000000],
  ]) {
    data[key] = integer(b[key], min, max);
  }
  for (const key of [
    "name",
    "address",
    "phone",
    "logo",
    "email",
    "opening",
    "closing",
    "timeZone",
    "currency",
  ])
    data[key] = str(
      b[key],
      key === "logo" ? 1000 : 250,
      ["name", "timeZone", "currency"].includes(key)
    );
  check(!data.logo || /^https:\/\//.test(data.logo), "Use an HTTPS logo URL");
  check(!data.email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email), "Invalid email");
  check(data.currency === "INR", "The ledger uses INR");
  minutes(data.opening);
  minutes(data.closing);
  try {
    new Intl.DateTimeFormat("en", { timeZone: data.timeZone });
  } catch {
    check(false, "Invalid time zone");
  }
  check(
    Array.isArray(b.holidays) &&
      Array.isArray(b.plans) &&
      Array.isArray(b.seats) &&
      b.plans.length &&
      b.plans.length <= 100
  );
  data.holidays = b.holidays.map((value) => {
    date(value);
    return value;
  });
  data.plans = b.plans.map((p) => {
    check(
      /^[\w-]+$/.test(str(p.key, 40, true)) &&
        ["Daily", "Weekly", "Monthly", "Quarterly", "Annual"].includes(p.period),
      "Check plan key and duration"
    );
    if (p.start) minutes(p.start);
    return {
      name: str(p.name, 80, true),
      key: p.key,
      hours: integer(p.hours, 1, 24),
      period: p.period,
      start: p.start || "",
      pricePaise: integer(p.pricePaise, 0, 100000000),
    };
  });
  data.seats = b.seats.map((c) => {
    check(
      ["", "Maintenance", "Reserved", "Unavailable"].includes(c.status || ""),
      "Invalid seat status"
    );
    return {
      no: integer(c.no, 1, data.capacity),
      label: str(c.label, 30),
      floor: str(c.floor, 60),
      room: str(c.room, 60),
      status: c.status || "",
    };
  });
  check(
    new Set(data.plans.map((p) => p.key)).size === data.plans.length &&
      new Set(data.seats.map((c) => c.no)).size === data.seats.length,
    "Duplicate seat or plan key"
  );
  return data;
}
r.put("/settings", (req) =>
  seatWrite(async () => {
    const data = validate(req.body);
    const blocked = data.seats.filter((c) => c.status).map((c) => c.no);
    check(
      !(await Booking.exists({
        ...current,
        $or: [
          { chairNo: { $gt: data.capacity } },
          { chairNo: { $in: blocked } },
          { planType: { $nin: data.plans.map((p) => p.key) } },
        ],
      })),
      "Transfer existing bookings before removing seats or plans",
      409
    );
    const lockers = await Booking.distinct("lockerNo", current);
    check(!lockers.some((n) => Number(n) > data.lockers), "A locker above this limit is allocated");
    const saved = await Settings.findByIdAndUpdate(
      "library",
      { $set: data },
      { upsert: true, new: true, runValidators: true }
    );
    await audit(req, "Settings changed", "library");
    return saved;
  })
);
r.get("/users", (req) =>
  list(
    User,
    { role: { $in: ["admin", "librarian"] }, ...search(req.query.q, ["username", "email"]) },
    req.query,
    ["username", "role"],
    "username email role disabled"
  )
);
r.post("/users", (req) =>
  transaction(async () => {
    check(["admin", "librarian"].includes(req.body.role));
    const user = await account(req.body, req.body.role);
    await audit(req, "Staff created", user.id, user.role);
    return { username: user.username };
  })
);
r.put("/users/:id", (req) =>
  transaction(async () => {
    const user = found(await User.findById(req.params.id));
    check(user.id !== req.user.id, "Cannot change your own access");
    if (req.body.role) {
      check(["admin", "librarian"].includes(user.role) && ["admin", "librarian"].includes(req.body.role));
      user.role = req.body.role;
    }
    if (typeof req.body.disabled === "boolean") user.disabled = req.body.disabled;
    user.version++;
    await user.save();
    await audit(
      req,
      "Account access changed",
      user.id,
      user.role + (user.disabled ? " disabled" : " enabled")
    );
  })
);
r.get("/logs", (req) => {
  const filter = search(req.query.q, ["actor", "action", "record", "detail"]);
  if (req.query.from || req.query.to)
    filter.at = require("../services/dates").range(req.query, req.settings.timeZone);
  return list(Audit, filter, { order: "desc", ...req.query }, ["at", "action", "actor"]);
});
module.exports = r;
