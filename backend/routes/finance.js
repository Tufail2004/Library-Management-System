const Transaction = require("../models/Transaction");
const { router, found, check, str, paise, transaction } = require("../services/common");
const { record, refund, income, expenses } = require("../services/money");
const { instant, day } = require("../services/dates");
const { finances } = require("../services/summary");
const r = router();
r.get("/", async (req) => ({ summary: await finances(req.settings), income, expenses }));
r.post("/", (req) =>
  transaction(async () => {
    const b = req.body;
    check(
      ["Income", "Expense"].includes(b.type) &&
        (b.type === "Expense" ? expenses : income).includes(b.category),
      "Invalid category"
    );
    const at = instant(b.date, req.settings.timeZone);
    check(at <= new Date(), "Cannot post future transactions");
    return record(req, {
      type: b.type,
      category: b.category,
      method: b.method,
      amount: paise(b.amount),
      title: str(b.title, 160, true),
      at: b.date === day(new Date(), req.settings.timeZone) ? new Date() : at,
      description: str(b.description, 500),
    });
  })
);
r.post("/:id/refund", (req) =>
  transaction(async () => refund(req, found(await Transaction.findById(req.params.id))))
);
module.exports = r;
