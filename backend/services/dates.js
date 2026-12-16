const { check } = require("./common");
const zone = "Asia/Kolkata";
function day(value = new Date(), timeZone = zone) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone }).format(new Date(value));
}
function time(value = new Date(), timeZone = zone) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(value));
}
function date(value) {
  check(
    typeof value === "string" &&
      /^\d{4}-\d\d-\d\d$/.test(value) &&
      Number.isFinite(Date.parse(value)) &&
      new Date(value).toISOString().startsWith(value),
    "Enter a valid date"
  );
  return new Date(value);
}
function addDays(value, n) {
  const d = new Date(value);
  d.setUTCDate(d.getUTCDate() + n);
  return d;
}
function iso(d) {
  return d.toISOString().slice(0, 10);
}
// Seat dates are civil dates stored at UTC midnight. Loan timestamps are real instants.
function instant(key, tz = zone, clock = "00:00") {
  const target = +date(key) + minutes(clock) * 60000;
  let guess = target;
  for (let i = 0; i < 3; i++) {
    const delta = target - (+date(day(guess, tz)) + minutes(time(guess, tz)) * 60000);
    if (!delta) break;
    guess += delta;
  }
  return new Date(guess);
}
function minutes(text) {
  check(typeof text === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(text), "Enter a valid time");
  return +text.slice(0, 2) * 60 + Number(text.slice(3));
}
function due(value, policy) {
  const next = addDays(day(value, policy.timeZone), policy.days + 1);
  return new Date(+instant(iso(next), policy.timeZone) - 1);
}
function range(q, tz) {
  const from = date(q.from || "1900-01-01"),
    to = date(q.to || day(new Date(), tz));
  check(from <= to, "Start date must precede end date");
  return { $gte: instant(iso(from), tz), $lt: instant(iso(addDays(to, 1)), tz) };
}
module.exports = { day, time, date, iso, addDays, instant, minutes, due, range, zone };
