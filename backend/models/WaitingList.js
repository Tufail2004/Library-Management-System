const mongoose = require("mongoose");

const waitingListSchema = new mongoose.Schema({
  name: { type: String, required: true },
  phone: { type: String, default: "" },
  planType: { type: String, enum: ["4hour", "8hour", "trial"], required: true },
  wantedStartTime: { type: String, required: true },
  status: { type: String, enum: ["waiting", "seated", "removed"], default: "waiting" },
  addedDate: { type: Date, default: Date.now }
});

module.exports = mongoose.model("WaitingList", waitingListSchema);
