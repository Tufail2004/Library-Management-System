const { libraryModel } = require("../config/library");
const mongoose = require("mongoose");
const userSchema = new mongoose.Schema({
  username: { type: String, required: true, unique: true },
  password: { type: String, required: true, select: false },
  role: { type: String, enum: ["admin", "librarian"], required: true },
  email: { type: String, unique: true, sparse: true },
  version: { type: Number, default: 0 },
  disabled: Boolean,
  muted: [String],
  remindersAt: Date,
});
module.exports = libraryModel("User", userSchema);
