const jwt = require("jsonwebtoken");
const User = require("../models/User");
const { inDemo } = require("../config/library");
const { wrap, check } = require("../services/common");
const { settingsForLibrary } = require("../models/Operations");
module.exports = wrap(async (req, res, next) => {
  let decoded;
  try {
    const token = req.headers.authorization?.match(/^Bearer (\S+)$/)?.[1];
    decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] });
  } catch {
    check(false, "Please sign in again", 401);
  }
  async function authorize() {
    const user = await User.findById(decoded.id);
    check(
      user &&
        !user.disabled &&
        user.version === decoded.version &&
        ["admin", "librarian"].includes(user.role),
      "Please sign in again",
      401
    );
    req.user = user;
    req.settings = await settingsForLibrary();
    next();
  }
  return decoded.demo === true ? inDemo(authorize) : authorize();
});
