const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const { inDemo } = require("../config/library");
const { audit, Throttle } = require("../models/Operations");
const { router, check, str, wrap, digest } = require("../services/common");
const { account } = require("../services/accounts");
const r = router();
r.use(
  wrap(async (req, res, next) => {
    const slot = Math.floor(Date.now() / 900000);
    const hit = await Throttle.findOneAndUpdate(
      { _id: digest([req.ip, slot].join("/")) },
      { $inc: { count: 1 }, $set: { expires: new Date(Date.now() + 1800000) } },
      { new: true, upsert: true }
    );
    check(hit.count <= 30, "Too many attempts. Try again in 15 minutes.", 429);
    next();
  })
);
const roles = ["admin", "librarian"];
r.post("/register", async ({ body }) => {
  check(roles.includes(body.role), "Choose Admin or Librarian");
  const username = str(body.username, 60, true);
  check(!(await User.exists({ username })), "Username already in use", 409);
  return inDemo(async () => {
    await account({ username, password: body.password }, body.role, 5);
    return { message: "Account created. Sign in to continue." };
  });
});
r.post("/login", async (req) => {
  const username = str(req.body.username, 60, true);
  const { password, role } = req.body;
  const privateUser = await User.findOne({ username }).select("+password");
  async function signIn(user, demo) {
    check(roles.includes(role) && user?.role === role && !user.disabled &&
      typeof password === "string" && await bcrypt.compare(password, user.password),
      "Incorrect username, password or role", 401);
    req.user = user;
    await audit(req, "Login", user.id);
    const token = jwt.sign({ id: user.id, version: user.version, demo }, process.env.JWT_SECRET, { expiresIn: "8h" });
    return { token, user: { username, role } };
  }
  if (privateUser) return signIn(privateUser, false);
  return inDemo(async () => signIn(await User.findOne({ username }).select("+password"), true));
});
module.exports = r;
