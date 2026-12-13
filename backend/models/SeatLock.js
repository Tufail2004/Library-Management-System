const mongoose = require("mongoose");

const seatLockSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  lockedUntil: { type: Date, required: true }
});

module.exports = mongoose.model("SeatLock", seatLockSchema);
