const Transaction = require("../models/Transaction");
const { check, paise } = require("./common");
const { audit } = require("../models/Operations");
const methods = ["cash", "UPI", "card", "bank"];
const expenses = [
  "Electricity",
  "Rent",
  "Internet",
  "Employee salaries",
  "Cleaning",
  "Maintenance",
  "Furniture",
  "Books purchased",
  "Stationery",
  "Other expenses",
];
const income = ["Registration fees", "Other income"];
async function record(req, fields) {
  check(methods.includes(fields.method), "Choose a payment method");
  check(Number.isSafeInteger(fields.amount) && fields.amount > 0, "Enter an amount greater than zero");
  const row = new Transaction({ ...fields, type: fields.type || "Income", actor: req.user.username });
  row.receipt = "R-" + row.id.toUpperCase();
  await row.save();
  await audit(req, row.type + " recorded", row.id, row.category);
  return row;
}
function bookingAmounts(b) {
  const charge = b.chargePaise ?? Math.round((b.price + b.lockerPrice) * 100);
  const paid = b.paidPaise ?? Math.round(b.amountPaid * 100);
  return { charge, paid, balance: b.status === "cancelled" ? 0 : Math.max(0, charge - paid) };
}
async function collect(req, b, value, method) {
  const amount = paise(value);
  const { balance, paid } = bookingAmounts(b);
  check(amount && amount <= balance, "Payment exceeds the outstanding balance or is zero", 409);
  const locker = Math.max(0, amount - Math.max(0, balance - (b.lockerDue || 0)));
  const entry = await record(req, {
    category: "Membership fees",
    amount,
    locker,
    method,
    member: b.member,
    booking: b._id,
    title: b.memberId + " · Chair " + b.chairNo,
  });
  b.lockerDue = (b.lockerDue || 0) - locker;
  b.paidPaise = paid + amount;
  b.amountPaid = b.paidPaise / 100;
  b.paymentMethod = method;
  b.paymentStatus = amount === balance ? "paid" : "pending";
  b.payments.push({
    amount: amount / 100,
    lockerAmount: locker / 100,
    paymentMethod: method,
    paidAt: entry.at,
    receipt: entry.receipt,
  });
  return entry;
}
async function refund(req, original) {
  const amount = paise(req.body.amount);
  check(
    original.type === "Income" && amount > 0 && amount <= original.amount - original.refunded,
    "Invalid refund amount",
    409
  );
  const locker = Math.max(0, Math.min(amount, original.locker - original.refunded));
  original.refunded += amount;
  await original.save();
  const { member, booking, loan, category, title } = original;
  if (booking) {
    const b = await require("../models/SeatBooking").findById(booking);
    b.paidPaise -= amount;
    b.amountPaid = b.paidPaise / 100;
    b.lockerDue += locker;
    b.paymentStatus = "pending";
    await b.save();
  }
  if (loan) await require("../models/Issue").updateOne({ _id: loan }, { $inc: { paidPaise: -amount } });
  return record(req, {
    type: "Refund",
    title,
    category,
    member,
    booking,
    loan,
    amount,
    locker,
    method: req.body.method,
    original: original._id,
  });
}
const signed = { $cond: [{ $eq: ["$type", "Refund"] }, { $multiply: ["$amount", -1] }, "$amount"] };
const revenue = { $cond: [{ $eq: ["$type", "Expense"] }, 0, signed] };
const cost = { $cond: [{ $eq: ["$type", "Expense"] }, "$amount", 0] };
module.exports = {
  record,
  collect,
  refund,
  bookingAmounts,
  methods,
  expenses,
  income,
  signed,
  revenue,
  cost,
};
