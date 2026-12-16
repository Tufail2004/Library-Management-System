const { libraryModel } = require("../config/library");
const mongoose = require("mongoose");

const seatLockSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  revision: Number,
  lockedUntil: { type: Date, required: true },
});

module.exports = libraryModel("SeatLock", seatLockSchema);
