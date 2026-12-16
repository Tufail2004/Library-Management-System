const { libraryModel } = require("../config/library");
const mongoose = require("mongoose");

const memberSchema = new mongoose.Schema({
  archived: Boolean,
  inactive: Boolean,
  photo: String,
  address: String,
  course: String,
  expiry: String,
  emergency: String,
  changes: Number,
  name: { type: String, required: true },
  memberId: { type: String, required: true, unique: true },
  email: { type: String, default: "" },
  phone: { type: String, default: "" },
  joinedDate: { type: Date, default: Date.now },
});

memberSchema.index({ name: 1 });
module.exports = libraryModel("Member", memberSchema);
