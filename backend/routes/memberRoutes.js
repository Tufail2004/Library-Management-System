const express = require("express");
const Member = require("../models/Member");
const Issue = require("../models/Issue");
const protect = require("../middleware/auth");

const router = express.Router();

// all members
router.get("/", protect, async (req, res) => {
  try {
    const members = await Member.find().sort({ name: 1 });
    res.json(members);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// one member with their issued books and fines
router.get("/:id", protect, async (req, res) => {
  try {
    const member = await Member.findById(req.params.id);
    if (!member) return res.status(404).json({ message: "Member not found" });

    const issuedBooks = await Issue.find({ member: member._id, status: { $in: ["active", "overdue"] } });
    let totalFinePending = 0;
    issuedBooks.forEach(function (i) { totalFinePending += i.fine || 0; });

    res.json({ member, issuedBooks, totalFinePending });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// add a member, memberId is made for you if you leave it empty
router.post("/", protect, async (req, res) => {
  try {
    let memberId = req.body.memberId;
    if (!memberId) {
      const count = await Member.countDocuments();
      memberId = "LIB-" + (101 + count);
    }
    const member = new Member({
      name: req.body.name,
      memberId: memberId,
      email: req.body.email || "",
      phone: req.body.phone || ""
    });
    await member.save();
    res.json(member);
  } catch (err) {
    if (err.code === 11000) {
      return res.status(400).json({ message: "This member ID already exists" });
    }
    res.status(500).json({ message: err.message });
  }
});

// edit a member
router.put("/:id", protect, async (req, res) => {
  try {
    const member = await Member.findById(req.params.id);
    if (!member) return res.status(404).json({ message: "Member not found" });
    member.name = req.body.name || member.name;
    member.email = req.body.email || member.email;
    member.phone = req.body.phone || member.phone;
    await member.save();
    res.json(member);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// remove a member (only when they have no books out)
router.delete("/:id", protect, async (req, res) => {
  try {
    const out = await Issue.findOne({ member: req.params.id, status: { $in: ["active", "overdue"] } });
    if (out) return res.status(400).json({ message: "Cannot remove, this member has books out" });
    await Member.findByIdAndDelete(req.params.id);
    res.json({ message: "Member removed" });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
