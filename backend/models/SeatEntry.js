const mongoose = require("mongoose");

const seatEntrySchema = new mongoose.Schema({
  booking: { type: mongoose.Schema.Types.ObjectId, ref: "SeatBooking", required: true },
  memberName: { type: String, required: true },
  chairNo: { type: Number, required: true },
  date: { type: Date, required: true },
  entryTime: { type: Date, required: true, default: Date.now },
  exitTime: { type: Date, default: null },
  outsideBookedTime: { type: Boolean, default: false }
});

module.exports = mongoose.model("SeatEntry", seatEntrySchema);
