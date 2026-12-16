const crypto = require("node:crypto");
const Member = require("../models/Member");
const Issue = require("../models/Issue");
const Booking = require("../models/SeatBooking");
const {
  check,
  found,
  list,
  str,
  search,
  router,
  transaction,
} = require("../services/common");
const { audit } = require("../models/Operations");
const { day, date } = require("../services/dates");
const { visible } = require("../services/inventory");
const { loanView, loanStages } = require("../services/loans");
const r = router();
function memberNumber() {
  return "LIB-" + crypto.randomBytes(5).toString("hex").toUpperCase();
}
r.get("/", (req) => {
  const today = day(new Date(), req.settings.timeZone);
  const inactive = { $or: [{ inactive: true }, { expiry: { $gt: "", $lt: today } }] };
  const filter = { ...visible, ...search(req.query.q, ["name", "memberId", "email", "phone"]) };
  if (req.query.status === "active") filter.$nor = [inactive];
  if (req.query.status === "inactive") filter.$and = [inactive];
  return list(Member, filter, req.query, ["name", "memberId", "joinedDate", "expiry"], "-changes");
});
async function profile(id) {
  const member = found(await Member.findById(id));
  const issuedBooks = await Issue.find({ member: id, returnDate: null });
  const [total] = await Issue.aggregate([
    { $match: { member: member._id } },
    ...loanStages(),
    { $group: { _id: null, pending: { $sum: "$balance" } } },
  ]);
  return {
    member,
    issuedBooks: issuedBooks.map((i) => loanView(i)),
    totalFinePending: (total?.pending || 0) / 100,
  };
}
r.get("/:id", (req) => profile(req.params.id));
async function save(req) {
  const b = req.body;
  const member = req.params.id
    ? found(await Member.findOne({ _id: req.params.id, ...visible }))
    : new Member({ memberId: str(b.memberId, 80) || memberNumber() });
  for (const name of ["name", "email", "phone", "address", "course", "expiry", "photo", "emergency"])
    if (name in b) member[name] = str(b[name], name === "photo" ? 1000 : 250, name === "name");
  if (b.joinedDate) member.joinedDate = date(b.joinedDate);
  if (member.expiry) date(member.expiry);
  if ("inactive" in b) member.inactive = String(b.inactive) === "true";
  check(!member.photo || /^https:\/\//.test(member.photo), "Use an HTTPS photo URL");
  check(!member.email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(member.email), "Invalid email");
  await member.save();
  await audit(req, req.params.id ? "Member updated" : "Member registered", member.id);
  return member;
}
r.post("/", (req) => transaction(() => save(req)));
r.put("/:id", (req) => transaction(() => save(req)));
r.delete("/:id", (req) =>
  transaction(async () => {
    const member = found(await Member.findById(req.params.id));
    check(
      !(await Issue.exists({ member: member._id, returnDate: null })) &&
        !(await Booking.exists({ member: member._id, status: { $in: ["active", "paused"] } })),
      "Close active loans and admissions first",
      409
    );
    member.archived = true;
    await member.save();
    await audit(req, "Member archived", member.id);
  })
);
r.get("/:id/history", async (req) => {
  const m = found(await Member.findById(req.params.id));
  check(["loans", "bookings", "attendance", "transactions", "fines"].includes(req.query.kind));
  return require("./reports").report(req, m._id);
});
module.exports = r;
module.exports.profile = profile;
module.exports.memberNumber = memberNumber;
