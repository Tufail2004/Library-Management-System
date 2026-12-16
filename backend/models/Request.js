const { libraryModel } = require("../config/library");
const mongoose = require("mongoose");
const id = mongoose.Schema.Types.ObjectId;
const schema = new mongoose.Schema(
  {
    member: id,
    book: id,
    loan: id,
    kind: String,
    title: String,
    status: { type: String, default: "Pending" },
    copyCode: String,
    until: Date,
  },
  { timestamps: true }
);
schema.index(
  { member: 1, book: 1, kind: 1 },
  { unique: true, partialFilterExpression: { status: "Pending" } }
);
module.exports = libraryModel("Request", schema);
