const mongoose = require("mongoose");

const bookSchema = new mongoose.Schema({
  title: { type: String, required: true },
  author: { type: String, required: true },
  isbn: { type: String, required: true, unique: true },
  category: { type: String, default: "" },
  totalCopies: { type: Number, default: 1, min: 1 },
  availableCopies: { type: Number, default: 1, min: 0 },
  coverColour: { type: String, default: "#2E4A3B" },
  createdAt: { type: Date, default: Date.now }
});

bookSchema.pre("validate", function (next) {
  if (this.availableCopies > this.totalCopies) {
    this.invalidate("availableCopies", "Available copies cannot be greater than total copies");
  }
  next();
});

module.exports = mongoose.model("Book", bookSchema);
