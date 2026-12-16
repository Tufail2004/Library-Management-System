const { day, date, due, zone } = require("./dates");
function policyFor({ days = 24, finePaise = 1000, maxBooks = 3, renewals = 1, timeZone = zone } = {}) {
  return { days, finePaise, maxBooks, renewals, timeZone };
}
function loanView(row, now = new Date()) {
  const item = row.toObject ? row.toObject() : { ...row };
  const p = item.policy || policyFor();
  const returned = item.status === "returned";
  const daysLate = Math.max(
    0,
    (date(day(item.returnDate || now, p.timeZone)) - date(day(item.dueDate, p.timeZone))) / 86400000
  );
  const assessed = returned ? (item.finePaise ?? Math.round(item.fine * 100)) : daysLate * p.finePaise;
  const paid = item.paidPaise || 0,
    waived = item.waivedPaise || 0;
  const review = returned && assessed > 0 && item.finePaise == null && item.paidPaise == null;
  const balance = review ? 0 : Math.max(0, assessed - paid - waived);
  const state = review
    ? "Review"
    : balance
      ? paid
        ? "Partial"
        : "Unpaid"
      : waived
        ? "Waived"
        : paid
          ? "Paid"
          : "Clear";
  return {
    ...item,
    daysLate,
    status: returned ? "returned" : daysLate ? "overdue" : "active",
    fine: assessed / 100,
    finePaise: assessed,
    paidPaise: paid,
    waivedPaise: waived,
    balance,
    state,
  };
}
// Mirrors loanView in reports without rewriting the loan on every read.
function loanStages() {
  const timezone = { $ifNull: ["$policy.timeZone", zone] };
  const returned = { $eq: ["$status", "returned"] };
  return [
    {
      $set: {
        daysLate: {
          $max: [
            0,
            {
              $dateDiff: {
                startDate: "$dueDate",
                endDate: { $ifNull: ["$returnDate", "$$NOW"] },
                unit: "day",
                timezone,
              },
            },
          ],
        },
        paidPaise: { $ifNull: ["$paidPaise", 0] },
        waivedPaise: { $ifNull: ["$waivedPaise", 0] },
      },
    },
    {
      $set: {
        review: {
          $and: [
            returned,
            { $gt: ["$fine", 0] },
            { $eq: [{ $ifNull: ["$finePaise", null] }, null] },
            { $eq: ["$paidPaise", 0] },
            { $eq: ["$waivedPaise", 0] },
          ],
        },
        finePaise: {
          $cond: [
            returned,
            { $ifNull: ["$finePaise", { $round: [{ $multiply: ["$fine", 100] }, 0] }] },
            { $multiply: ["$daysLate", { $ifNull: ["$policy.finePaise", 1000] }] },
          ],
        },
        status: {
          $cond: [returned, "returned", { $cond: [{ $gt: ["$daysLate", 0] }, "overdue", "active"] }],
        },
      },
    },
    {
      $set: {
        balance: {
          $cond: [
            "$review",
            0,
            { $max: [0, { $subtract: ["$finePaise", { $add: ["$paidPaise", "$waivedPaise"] }] }] },
          ],
        },
        fine: { $divide: ["$finePaise", 100] },
      },
    },
    {
      $set: {
        state: {
          $cond: [
            "$review",
            "Review",
            {
              $cond: [
                { $gt: ["$balance", 0] },
                { $cond: [{ $gt: ["$paidPaise", 0] }, "Partial", "Unpaid"] },
                {
                  $cond: [
                    { $gt: ["$waivedPaise", 0] },
                    "Waived",
                    { $cond: [{ $gt: ["$paidPaise", 0] }, "Paid", "Clear"] },
                  ],
                },
              ],
            },
          ],
        },
      },
    },
  ];
}
module.exports = { loanView, policyFor, loanStages, due };
