const { libraryModel } = require("../config/library");
const mongoose = require("mongoose");
const schema = new mongoose.Schema({
  user: mongoose.Schema.Types.ObjectId,
  key: String,
  message: String,
  attempted: [String],
  accepted: [String],
  failed: [String],
  category: String,
  read: { type: Boolean, default: false },
  createdAt: { type: Date, default: Date.now },
});
schema.index({ user: 1, key: 1 }, { unique: true });
schema.index({ user: 1, read: 1 });
schema.index({ user: 1, createdAt: -1 });
module.exports = libraryModel("Notice", schema);
