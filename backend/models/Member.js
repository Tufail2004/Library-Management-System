const mongoose = require("mongoose");

const memberSchema = new mongoose.Schema({
  name: { type: String, required: true },
  memberId: { type: String, required: true, unique: true },
  email: { type: String, default: "" },
  phone: { type: String, default: "" },
  joinedDate: { type: Date, default: Date.now }
});

module.exports = mongoose.model("Member", memberSchema);
