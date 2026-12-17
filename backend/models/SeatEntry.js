const { libraryModel } = require("../config/library");
const mongoose = require("mongoose");

const seatEntrySchema = new mongoose.Schema({
  member: mongoose.Schema.Types.ObjectId,
  corrections: [
    {
      actor: mongoose.Schema.Types.ObjectId,
      at: Date,
      reason: String,
      previousEntry: Date,
      previousExit: Date,
    },
  ],
  booking: { type: mongoose.Schema.Types.ObjectId, ref: "SeatBooking", required: true },
  memberName: { type: String, required: true },
  chairNo: { type: Number, required: true },
  date: { type: Date, required: true },
  entryTime: { type: Date, required: true, default: Date.now },
  exitTime: { type: Date, default: null },
  outsideBookedTime: { type: Boolean, default: false },
});

seatEntrySchema.index(
  { member: 1 },
  { unique: true, partialFilterExpression: { member: { $type: "objectId" }, exitTime: null } }
);
seatEntrySchema.index({ entryTime: -1 });
seatEntrySchema.index({ exitTime: 1, entryTime: -1 });
seatEntrySchema.index({ booking: 1 });
module.exports = libraryModel("SeatEntry", seatEntrySchema);
