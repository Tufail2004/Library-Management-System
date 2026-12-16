const User = require("../models/User");
const Notice = require("../models/Notice");
const reminders = require("../services/reminders");
const { router, list } = require("../services/common");
const r = router();
r.get("/", async (req) => {
  const user = req.user.id;
  if (req.query.count) {
    if (!req.user.remindersAt || Date.now() - req.user.remindersAt > 60000) {
      await reminders(req.user, req.settings);
      await User.updateOne({ _id: user }, { remindersAt: new Date() });
    }
    return { unread: await Notice.countDocuments({ user, read: false }) };
  }
  return list(Notice, { user }, { ...req.query, order: "desc" }, ["createdAt"]);
});
r.post("/read", async (req) => {
  const filter = { user: req.user._id };
  if (req.body.id !== "all") filter._id = require("../services/common").str(req.body.id, 24, true);
  await Notice.updateMany(filter, { read: true });
});
module.exports = r;
