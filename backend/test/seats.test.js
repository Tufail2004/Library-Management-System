const { bookingOverlap, periodEnd } = require("../services/seats");
const { date, iso } = require("../services/dates");
const test = require("node:test");
const assert = require("node:assert/strict");
test("adjacent shifts and overnight conflicts", () => {
  const d = date("2026-01-31"),
    next = date("2026-02-01");
  const row = { chairNo: 1, startDate: d, endDate: d, startTime: "21:00", endTime: "02:00" };
  assert.equal(bookingOverlap(row, 1, "01:00", "03:00", next, next), true);
  assert.equal(bookingOverlap(row, 1, "02:00", "06:00", next, next), false);
  assert.equal(bookingOverlap(row, 1, "01:00", "03:00", d, d), false);
  assert.equal(bookingOverlap(row, 1, "23:00", "03:00", d, d), true);
  assert.equal(iso(periodEnd(d, "Monthly")), "2026-02-28");
});
