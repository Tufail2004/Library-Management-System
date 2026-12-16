const { libraryModel } = require("../config/library");
const mongoose = require("mongoose");

const seatBookingSchema = new mongoose.Schema(
  {
    member: { type: mongoose.Schema.Types.ObjectId, ref: "Member", required: true },
    memberName: { type: String, required: true },
    memberId: { type: String, required: true },
    chairNo: { type: Number, required: true, min: 1 },
    planType: { type: String, required: true },
    planHours: { type: Number, required: true },
    chargePaise: Number,
    paidPaise: Number,
    lockerDue: Number,
    discountPaise: Number,
    history: [
      {
        action: String,
        at: { type: Date, default: Date.now },
        chairNo: Number,
        startTime: String,
        endDate: Date,
        charge: Number,
      },
    ],
    price: { type: Number, required: true },
    lockerNo: { type: String, default: "" },
    lockerPrice: { type: Number, default: 0 },
    amountPaid: { type: Number, default: 0 },
    payments: [
      {
        receipt: String,
        amount: { type: Number, required: true },
        lockerAmount: { type: Number, default: 0 },
        paymentMethod: { type: String, default: "" },
        paidAt: { type: Date, default: Date.now },
      },
    ],
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    status: { type: String, enum: ["active", "paused", "expired", "cancelled"], default: "active" },
    pauseStart: { type: Date, default: null },
    pauseDays: { type: Number, default: 0 },
    paymentStatus: { type: String, enum: ["paid", "pending"], default: "pending" },
    paymentMethod: { type: String, enum: ["cash", "UPI", "card", "bank", ""], default: "" },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

seatBookingSchema.index({ chairNo: 1, status: 1, endDate: 1 });
seatBookingSchema.index({ member: 1, status: 1 });
seatBookingSchema.index({ status: 1, endDate: 1 });
seatBookingSchema.index({ lockerNo: 1, status: 1 });
module.exports = libraryModel("SeatBooking", seatBookingSchema);
