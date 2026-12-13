const express = require("express");
const Book = require("../models/Book");
const Issue = require("../models/Issue");
const protect = require("../middleware/auth");

const router = express.Router();

// stock counts for the dashboard and book list
router.get("/stock", protect, async (req, res) => {
  try {
    const books = await Book.find().sort({ title: 1 });
    const list = books.map(function (book) {
      return Object.assign(book.toObject(), {
        copiesOut: book.totalCopies - book.availableCopies
      });
    });
    res.json({
      books: list,
      totalBooks: books.length,
      totalCopies: books.reduce(function (sum, book) { return sum + book.totalCopies; }, 0),
      copiesOut: books.reduce(function (sum, book) { return sum + book.totalCopies - book.availableCopies; }, 0),
      copiesAvailable: books.reduce(function (sum, book) { return sum + book.availableCopies; }, 0),
      outOfStockBooks: books.filter(function (book) { return book.availableCopies === 0; }).length
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// all books, or search by title, author, isbn
router.get("/", protect, async (req, res) => {
  try {
    let books;
    if (req.query.q) {
      const q = new RegExp(req.query.q, "i");
      books = await Book.find({ $or: [{ title: q }, { author: q }, { isbn: q }] });
    } else {
      books = await Book.find().sort({ title: 1 });
    }
    res.json(books);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// one book
router.get("/:id", protect, async (req, res) => {
  try {
    const book = await Book.findById(req.params.id);
    if (!book) return res.status(404).json({ message: "Book not found" });
    res.json(book);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// add a book
router.post("/", protect, async (req, res) => {
  try {
    const totalCopies = Number(req.body.totalCopies === undefined ? 1 : req.body.totalCopies);
    if (!Number.isInteger(totalCopies) || totalCopies < 1) {
      return res.status(400).json({ message: "Total copies must be a whole number greater than 0" });
    }
    const book = new Book(Object.assign({}, req.body, {
      totalCopies: totalCopies,
      availableCopies: totalCopies
    }));
    await book.save();
    res.json(book);
  } catch (err) {
    if (err.code === 11000) {
      return res.status(400).json({ message: "A book with this ISBN already exists" });
    }
    res.status(500).json({ message: err.message });
  }
});

// edit a book
router.put("/:id", protect, async (req, res) => {
  try {
    const book = await Book.findById(req.params.id);
    if (!book) return res.status(404).json({ message: "Book not found" });
    const out = book.totalCopies - book.availableCopies;
    const totalCopies = req.body.totalCopies === undefined ? book.totalCopies : Number(req.body.totalCopies);
    if (!Number.isInteger(totalCopies) || totalCopies < 1) {
      return res.status(400).json({ message: "Total copies must be a whole number greater than 0" });
    }
    if (totalCopies < out) {
      return res.status(400).json({ message: out + " copies are out right now. Total cannot be less than " + out + "." });
    }

    const updated = await Book.findOneAndUpdate(
      { _id: book._id, totalCopies: book.totalCopies, availableCopies: book.availableCopies },
      { $set: {
        title: req.body.title || book.title,
        author: req.body.author || book.author,
        category: req.body.category === undefined ? book.category : req.body.category,
        coverColour: req.body.coverColour || book.coverColour,
        totalCopies: totalCopies,
        availableCopies: totalCopies - out
      } },
      { new: true, runValidators: true }
    );
    if (!updated) return res.status(409).json({ message: "Stock changed while editing. Reload the page and try again." });
    res.json(updated);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// delete a book (only when no copy is out)
router.delete("/:id", protect, async (req, res) => {
  try {
    const out = await Issue.findOne({ book: req.params.id, status: { $in: ["active", "overdue"] } });
    if (out) return res.status(400).json({ message: "Cannot delete, a copy is issued right now" });
    await Book.findByIdAndDelete(req.params.id);
    res.json({ message: "Book deleted" });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
