const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../models/User");

const router = express.Router();

// make a new account
router.post("/register", async (req, res) => {
  const { username, password, role } = req.body;
  if (!username || !password) {
    return res.status(400).json({ message: "Username and password are needed" });
  }
  try {
    const old = await User.findOne({ username });
    if (old) return res.status(400).json({ message: "Username already taken" });

    const hash = await bcrypt.hash(password, 10);
    const user = new User({ username, password: hash, role: role || "librarian" });
    await user.save();
    res.json({ message: "Account created" });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// login and get a token
router.post("/login", async (req, res) => {
  const { username, password } = req.body;
  try {
    const user = await User.findOne({ username });
    if (!user) return res.status(400).json({ message: "Wrong username or password" });

    const ok = await bcrypt.compare(password, user.password);
    if (!ok) return res.status(400).json({ message: "Wrong username or password" });

    const token = jwt.sign(
      { id: user._id, username: user.username, role: user.role },
      process.env.JWT_SECRET || "librarysecret",
      { expiresIn: "7d" }
    );
    res.json({ token, user: { username: user.username, role: user.role } });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
