const { libraryModel } = require("../config/library");
const mongoose = require("mongoose");

const bookSchema = new mongoose.Schema({
  archived: Boolean,
  cover: String,
  publisher: String,
  edition: String,
  year: Number,
  language: String,
  rack: String,
  shelf: String,
  purchaseDate: String,
  purchasePaise: Number,
  condition: String,
  copies: [
    {
      _id: false,
      code: { type: String, required: true },
      status: {
        type: String,
        enum: ["Available", "Issued", "Reserved", "Lost", "Damaged", "Maintenance", "Retired"],
        required: true,
      },
      holder: mongoose.Schema.Types.ObjectId,
      holdUntil: Date,
    },
  ],
  title: { type: String, required: true },
  author: { type: String, required: true },
  isbn: { type: String, required: true, unique: true },
  category: { type: String, default: "" },
  totalCopies: { type: Number, default: 1, min: 1 },
  availableCopies: { type: Number, default: 1, min: 0 },
  coverColour: { type: String, default: "#2E4A3B" },
  createdAt: { type: Date, default: Date.now },
});

bookSchema.pre("validate", function (next) {
  if (this.availableCopies > this.totalCopies) {
    this.invalidate("availableCopies", "Available copies cannot be greater than total copies");
  }
  next();
});

bookSchema.index({ "copies.code": 1 }, { unique: true, sparse: true });
bookSchema.index({ title: 1, _id: 1 });
bookSchema.index({ "copies.holdUntil": 1 }, { sparse: true });
bookSchema.index({ availableCopies: 1 });
module.exports = libraryModel("Book", bookSchema);
