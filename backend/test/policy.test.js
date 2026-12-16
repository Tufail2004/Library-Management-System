const test = require("node:test");
const assert = require("node:assert/strict");
const { loanView, due, policyFor } = require("../services/loans");
const { day } = require("../services/dates");
const policy = policyFor();
for (const [start, end] of [
  ["2026-01-31", "2026-02-24"],
  ["2026-12-20", "2027-01-13"],
  ["2024-02-05", "2024-02-29"],
  ["2024-02-29", "2024-03-24"],
]) {
  test("24 calendar days from " + start, () => assert.equal(day(due(start, policy)), end));
}
test("no early charge and recurring daily assessment", () => {
  const row = { dueDate: new Date("2026-05-01T04:00Z"), policy };
  assert.equal(loanView(row, "2026-05-01T18:29:59Z").balance, 0);
  assert.equal(loanView(row, "2026-05-01T18:30Z").balance, 1000);
  assert.equal(loanView({ ...row, paidPaise: 500 }, "2026-05-03T18:30Z").balance, 2500);
});
