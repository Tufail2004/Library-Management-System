const { libraryModel } = require("../config/library");
const mongoose = require("mongoose");
const id = mongoose.Schema.Types.ObjectId;
const schema = new mongoose.Schema({
  receipt: { type: String, required: true, unique: true },
  source: { type: String, unique: true, sparse: true },
  type: { type: String, enum: ["Income", "Expense", "Refund"], required: true },
  category: String,
  title: String,
  amount: { type: Number, required: true },
  locker: { type: Number, default: 0 },
  method: String,
  description: String,
  actor: String,
  at: { type: Date, default: Date.now, index: true },
  member: id,
  booking: id,
  loan: id,
  original: id,
  refunded: { type: Number, default: 0 },
});
schema.index({ member: 1, at: -1 });
schema.index({ category: 1, at: -1 });
module.exports = libraryModel("Transaction", schema);
