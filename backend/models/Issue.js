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
  dueDate: { type: Date, required: true },
  returnDate: { type: Date, default: null },
  status: { type: String, default: "active" }, // active, overdue, returned
  fine: { type: Number, default: 0 }
});

module.exports = mongoose.model("Issue", issueSchema);
