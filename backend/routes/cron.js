const { router, check } = require("../services/common");
const reminders = require("../services/reminders");
const User = require("../models/User");
const { settingsForLibrary } = require("../models/Operations");
const r = router();
r.get("/", async (req) => {
  check(
    process.env.CRON_SECRET?.length >= 32 &&
      req.headers.authorization === "Bearer " + process.env.CRON_SECRET,
    "Unauthorized",
    401
  );
  const s = await settingsForLibrary();
  await require("../services/inventory").releaseExpired();
  await require("../services/seats").refreshBookings(s);
  for await (const user of User.find({ role: { $in: ["admin", "librarian"] }, disabled: { $ne: true } }).cursor()) {
    await reminders(user, s);
  }
  return { ok: true };
});
module.exports = r;
