const Request = require("../models/Request");
const Member = require("../models/Member");
const Book = require("../models/Book");
const Issue = require("../models/Issue");
const { audit } = require("../models/Operations");
const { router, staff, check, found, transaction, list } = require("../services/common");
const { visible, eligible, renew, sync } = require("../services/inventory");
const { due } = require("../services/loans");
const r = router();
r.get("/", (req) => list(Request, { status: "Pending" }, { order: "desc", ...req.query }, ["createdAt"]));
r.post("/:id", (req) =>
  transaction(async () => {
    staff(req);
    const request = found(await Request.findOne({ _id: req.params.id, status: "Pending" }));
    const member = found(await Member.findById(request.member));
    request.status = req.body.approve === true ? "Approved" : "Declined";
    if (request.status === "Approved") {
      eligible(member, req.settings);
      if (request.kind === "Renew") await renew(req, found(await Issue.findById(request.loan)));
      else {
        const book = found(await Book.findOne({ _id: request.book, ...visible }));
        const item = found(
          book.copies.find((c) => c.status === "Available"),
          "No copies available"
        );
        check(
          !book.copies.some((c) => c.holder?.equals(member)) &&
            !(await Issue.exists({ member: member._id, book: book._id, returnDate: null })),
          "Already borrowed or reserved"
        );
        item.status = "Reserved";
        item.holder = request.member;
        item.holdUntil = due(new Date(), {
          days: req.settings.holdDays,
          timeZone: req.settings.timeZone,
        });
        request.copyCode = item.code;
        request.until = item.holdUntil;
        sync(book);
        await book.save();
      }
    }
    await request.save();
    await audit(req, "Request " + request.status, request.id);
    return request;
  })
);
module.exports = r;
