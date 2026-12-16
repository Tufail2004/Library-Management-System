const { libraryModel } = require("../config/library");
const mongoose = require("mongoose");

const waitingListSchema = new mongoose.Schema({
  name: { type: String, required: true },
  phone: { type: String, default: "" },
  planType: { type: String, required: true },
  wantedStartTime: { type: String, required: true },
  status: { type: String, enum: ["waiting", "seated", "removed"], default: "waiting" },
  addedDate: { type: Date, default: Date.now },
});

module.exports = libraryModel("WaitingList", waitingListSchema);
