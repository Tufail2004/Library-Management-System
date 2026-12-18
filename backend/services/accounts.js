const bcrypt = require("bcryptjs");
const { str, check } = require("./common");
const User = require("../models/User");
function hash(password, minimumPasswordLength = 10) {
  check(
    typeof password === "string" && password.length >= minimumPasswordLength && Buffer.byteLength(password) <= 72,
    "Use at least " + minimumPasswordLength + " characters and at most 72 bytes"
  );
  return bcrypt.hash(password, 12);
}
async function account(body, role, minimumPasswordLength) {
  const username = str(body.username, 60, true);
  check(
    /^[\p{L}\p{N}_.-]{3,60}$/u.test(username),
    "Use 3–60 letters, digits, dots, dashes or underscores"
  );
  const email = str(body.email, 160).toLowerCase();
  check(!email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), "Invalid email");
  check(!email || !(await User.exists({ username: email })), "Email already in use", 409);
  return User.create({
    username,
    email: email || undefined,
    password: await hash(body.password, minimumPasswordLength),
    role,
  });
}
module.exports = { hash, account };
