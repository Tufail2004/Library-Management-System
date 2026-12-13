const express = require("express");
const Book = require("../models/Book");
const Member = require("../models/Member");
const Issue = require("../models/Issue");
const protect = require("../middleware/auth");

const router = express.Router();
const FINE_PER_DAY = 10; // rupees

// check active issues and mark the late ones as overdue
async function refreshOverdue() {
  const now = new Date();
  const late = await Issue.find({ status: "active", dueDate: { $lt: now } });
  for (const item of late) {
    const daysLate = Math.floor((now - item.dueDate) / (1000 * 60 * 60 * 24));
    item.status = "overdue";
    item.fine = daysLate * FINE_PER_DAY;
    await item.save();
  }
}

// all issues, filter with ?status=active or returned
router.get("/", protect, async (req, res) => {
  try {
    await refreshOverdue();
    const filter = {};
    if (req.query.status) filter.status = req.query.status;
    const issues = await Issue.find(filter).sort({ issueDate: -1 });
    res.json(issues);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// overdue books only
router.get("/overdue", protect, async (req, res) => {
  try {
    await refreshOverdue();
    const issues = await Issue.find({ status: "overdue" }).sort({ dueDate: 1 });
    res.json(issues);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// fines: collected, pending, and who owes what
router.get("/fines", protect, async (req, res) => {
  try {
    await refreshOverdue();
    const withFine = await Issue.find({ fine: { $gt: 0 } }).sort({ dueDate: 1 });
    let collected = 0;
    let pending = 0;
    withFine.forEach(function (i) {
      if (i.status === "returned") collected += i.fine;
      else pending += i.fine;
    });
    const returnsDone = await Issue.countDocuments({ status: "returned" });
    const overdueCount = await Issue.countDocuments({ status: "overdue" });
    const list = withFine.map(function (i) {
      return {
        bookTitle: i.bookTitle,
        memberName: i.memberName,
        dueDate: i.dueDate,
        daysLate: Math.floor((new Date(i.returnDate || Date.now()) - i.dueDate) / (1000 * 60 * 60 * 24)),
        fine: i.fine,
        status: i.status
      };
    });
    res.json({ collected, pending, returnsDone, overdueCount, list });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// reports: most-issued books and top readers
router.get("/reports", protect, async (req, res) => {
  try {
    const mostIssued = await Issue.aggregate([
      { $group: { _id: "$bookTitle", count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 5 }
    ]);
    const topReaders = await Issue.aggregate([
      { $group: { _id: "$memberId", memberName: { $first: "$memberName" }, count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 5 }
    ]);
    res.json({
      mostIssued: mostIssued.map(function (r) { return { bookTitle: r._id, count: r.count }; }),
      topReaders: topReaders.map(function (r) { return { memberId: r._id, memberName: r.memberName, count: r.count }; })
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// issue a book to a member
router.post("/", protect, async (req, res) => {
  try {
    const book = await Book.findById(req.body.bookId);
    if (!book) return res.status(404).json({ message: "Book not found" });
    const member = await Member.findById(req.body.memberId);
    if (!member) return res.status(404).json({ message: "Member not found" });

    const alreadyOut = await Issue.countDocuments({ member: member._id, status: { $in: ["active", "overdue"] } });
    if (alreadyOut >= 3) {
      return res.status(400).json({ message: "This member already has 3 books" });
    }
    const sameBook = await Issue.findOne({ book: book._id, member: member._id, status: { $in: ["active", "overdue"] } });
    if (sameBook) {
      return res.status(400).json({ message: "This member already has this book" });
    }

    const dueDate = new Date();
    dueDate.setDate(dueDate.getDate() + 14);

    // Reserve one copy atomically so two requests cannot take the last copy.
    const reserved = await Book.findOneAndUpdate(
      {
        _id: book._id,
        $expr: { $and: [
          { $gt: ["$availableCopies", 0] },
          { $lte: ["$availableCopies", "$totalCopies"] }
        ] }
      },
      { $inc: { availableCopies: -1 } },
      { new: true }
    );
    if (!reserved) {
      return res.status(400).json({ message: "No copies of this book are left." });
    }

    const issue = new Issue({
      book: reserved._id,
      member: member._id,
      bookTitle: reserved.title,
      bookIsbn: reserved.isbn,
      memberName: member.name,
      memberId: member.memberId,
      dueDate: dueDate
    });
    try {
      await issue.save();
    } catch (saveError) {
      await Book.updateOne({ _id: reserved._id, availableCopies: { $lt: reserved.totalCopies } }, { $inc: { availableCopies: 1 } });
      throw saveError;
    }
    res.json(issue);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// return a book, fine is worked out here
router.post("/:id/return", protect, async (req, res) => {
  try {
    const issue = await Issue.findById(req.params.id);
    if (!issue) return res.status(404).json({ message: "Issue not found" });
    if (issue.status === "returned") {
      return res.status(400).json({ message: "This book is already returned" });
    }

    const now = new Date();
    let fine = 0;
    if (now > issue.dueDate) {
      const daysLate = Math.floor((now - issue.dueDate) / (1000 * 60 * 60 * 24));
      fine = daysLate * FINE_PER_DAY;
    }
    const oldStatus = issue.status;
    const returned = await Issue.findOneAndUpdate(
      { _id: issue._id, status: { $in: ["active", "overdue"] } },
      { $set: { returnDate: now, status: "returned", fine: fine } },
      { new: true }
    );
    if (!returned) return res.status(400).json({ message: "This book is already returned" });

    const stock = await Book.updateOne(
      { _id: issue.book, $expr: { $lt: ["$availableCopies", "$totalCopies"] } },
      { $inc: { availableCopies: 1 } }
    );
    if (!stock.matchedCount) {
      await Issue.updateOne(
        { _id: issue._id, status: "returned", returnDate: now },
        { $set: { status: oldStatus, returnDate: null, fine: issue.fine } }
      );
      return res.status(409).json({ message: "Book stock is already at its total. Check this book's stock before returning it." });
    }
    res.json(returned);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
