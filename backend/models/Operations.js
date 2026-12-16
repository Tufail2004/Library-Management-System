const { libraryModel } = require("../config/library");
const mongoose = require("mongoose");
const { Schema } = mongoose;
const id = Schema.Types.ObjectId;
const Audit = libraryModel(
  "Audit",
  new Schema({
    user: id,
    actor: String,
    action: String,
    record: String,
    detail: String,
    at: { type: Date, default: Date.now, index: true },
  })
);
const Throttle = libraryModel(
  "Throttle",
  new Schema({ _id: String, count: Number, expires: { type: Date, expires: 0 } })
);
const settings = new Schema({
  _id: String,
  name: { type: String, default: "Library Management System" },
  address: String,
  phone: String,
  email: String,
  logo: String,
  timeZone: { type: String, default: "Asia/Kolkata" },
  currency: { type: String, default: "INR" },
  days: { type: Number, default: 24 },
  finePaise: { type: Number, default: 1000 },
  maxBooks: { type: Number, default: 3 },
  renewals: { type: Number, default: 1 },
  holdDays: { type: Number, default: 3 },
  capacity: { type: Number, default: 100 },
  lockers: { type: Number, default: 100 },
  lockerPaise: { type: Number, default: 10000 },
  opening: { type: String, default: "00:00" },
  closing: { type: String, default: "00:00" },
  holidays: [String],
  seats: [{ _id: false, no: Number, label: String, room: String, floor: String, status: String }],
  plans: {
    type: [
      {
        _id: false,
        key: String,
        name: String,
        hours: Number,
        pricePaise: Number,
        period: String,
        start: String,
      },
    ],
    default: () => [
      { key: "4hour", name: "4 hours", hours: 4, pricePaise: 50000, period: "Monthly" },
      { key: "8hour", name: "8 hours", hours: 8, pricePaise: 80000, period: "Monthly" },
      { key: "trial", name: "Trial", hours: 4, pricePaise: 5000, period: "Daily" },
    ],
  },
});
const Settings = libraryModel("Settings", settings);
async function settingsForLibrary() {
  return ((await Settings.findById("library")) || new Settings({ _id: "library" })).toObject();
}
async function audit(req, action, record, detail) {
  await Audit.create({
    user: req.user._id,
    actor: req.user.username,
    action,
    record: String(record || ""),
    detail,
  });
}
module.exports = { Audit, Throttle, Settings, settingsForLibrary, audit };
