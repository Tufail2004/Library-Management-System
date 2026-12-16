const { router, check } = require("../services/common");
const User = require("../models/User");
const { hash } = require("../services/accounts");
const { audit } = require("../models/Operations");
const bcrypt = require("bcryptjs");
const r = router();
r.get("/", async ({ user, settings }) => {
  const { username, role, muted } = user;
  return { username, role, muted, settings };
});
r.post("/logout", async (req) => {
  await User.updateOne({ _id: req.user.id }, { $inc: { version: 1 } });
});
r.post("/password", async (req) => {
  const user = await User.findById(req.user.id).select("+password");
  check(
    typeof req.body.current === "string" && (await bcrypt.compare(req.body.current, user.password)),
    "Incorrect password"
  );
  await User.updateOne(
    { _id: user.id },
    {
      $set: { password: await hash(req.body.password) },
      $inc: { version: 1 },
    }
  );
  await audit(req, "Password changed", user.id);
});
r.put("/preferences", async (req) => {
  const muted = req.body.muted;
  check(
    Array.isArray(muted) &&
      muted.every((x) => ["Books", "Membership", "Payments", "Requests", "Stock", "Seats"].includes(x))
  );
  const values = { muted, remindersAt: null };
  await User.updateOne({ _id: req.user.id }, values);
});
module.exports = r;
