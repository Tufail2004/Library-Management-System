const { libraryModel } = require("../config/library");
const mongoose = require("mongoose");

// one issue = one book given to one member
const issueSchema = new mongoose.Schema({
  book: { type: mongoose.Schema.Types.ObjectId, ref: "Book", required: true },
  member: { type: mongoose.Schema.Types.ObjectId, ref: "Member", required: true },
  bookTitle: { type: String, required: true },
  bookIsbn: { type: String, default: "" },
  memberName: { type: String, required: true },
  memberId: { type: String, required: true },
  issueDate: { type: Date, default: Date.now },
  policy: {
    type: new mongoose.Schema(
      {
        days: { type: Number, default: 24 },
        finePaise: { type: Number, default: 1000 },
        renewals: Number,
        maxBooks: Number,
        timeZone: String,
      },
      { _id: false }
    ),
    default: undefined,
  },
  copyCode: String,
  disposition: String,
  renewCount: { type: Number, default: 0 },
  paidPaise: Number,
  waivedPaise: Number,
  finePaise: Number,
  waiverReason: String,
  dueDate: {
    type: Date,
    required: true,
    default: function () {
      return require("../services/dates").due(
        this.issueDate || new Date(),
        this.policy || { days: 24 }
      );
    },
  },
  returnDate: { type: Date, default: null },
  status: { type: String, default: "active" }, // active, overdue, returned
  fine: { type: Number, default: 0 },
});

issueSchema.index({ member: 1, status: 1 });
issueSchema.index({ book: 1, status: 1 });
issueSchema.index({ status: 1, dueDate: 1 });
issueSchema.index({ issueDate: -1 });
issueSchema.index(
  { copyCode: 1 },
  { unique: true, partialFilterExpression: { copyCode: { $type: "string" }, returnDate: null } }
);
module.exports = libraryModel("Issue", issueSchema);
