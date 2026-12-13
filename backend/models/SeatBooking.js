const mongoose = require("mongoose");

const seatBookingSchema = new mongoose.Schema({
  member: { type: mongoose.Schema.Types.ObjectId, ref: "Member", required: true },
  memberName: { type: String, required: true },
  memberId: { type: String, required: true },
  chairNo: { type: Number, required: true, min: 1, max: 100 },
  planType: { type: String, enum: ["4hour", "8hour", "trial"], required: true },
  planHours: { type: Number, required: true },
  price: { type: Number, required: true },
  lockerNo: { type: String, default: "" },
  lockerPrice: { type: Number, default: 0 },
  amountPaid: { type: Number, default: 0 },
  payments: [{
    amount: { type: Number, required: true },
    lockerAmount: { type: Number, default: 0 },
    paymentMethod: { type: String, default: "" },
    paidAt: { type: Date, default: Date.now }
  }],
  startTime: { type: String, required: true },
  endTime: { type: String, required: true },
  startDate: { type: Date, required: true },
  endDate: { type: Date, required: true },
  status: { type: String, enum: ["active", "paused", "expired", "cancelled"], default: "active" },
  pauseStart: { type: Date, default: null },
  pauseDays: { type: Number, default: 0 },
  paymentStatus: { type: String, enum: ["paid", "pending"], default: "pending" },
  paymentMethod: { type: String, enum: ["cash", "UPI", "card", ""], default: "" },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null }
}, { timestamps: true });

module.exports = mongoose.model("SeatBooking", seatBookingSchema);
