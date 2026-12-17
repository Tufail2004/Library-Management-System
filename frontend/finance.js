const totals = stack();
const ledger = stack();
const requestedCategory = params.get("category");
const categoryFilter = field(
  "category",
  "Category",
  [["", "All categories"], ...(requestedCategory ? [requestedCategory] : [])],
  requestedCategory
);
async function financialSummary() {
  await render(totals, async () => {
    const { summary: f, income, expenses } = await apiRequest("/finance");
    const select = categoryFilter.lastChild;
    for (const category of [...income, ...expenses, "Membership fees", "Locker fees", "Book fines"])
      if (![...select.options].some((option) => option.value === category))
        select.add(new Option(category, category));
    function add(type) {
      ask(
        "Record " + type.toLowerCase(),
        [
          grid(
            field("title", "Title", "text", "", true),
            field("category", "Category", type === "Income" ? income : expenses),
            field("amount", "Amount in INR", "number", "", true),
            field("date", "Date", "date", today(), true),
            field("method", "Method", methods)
          ),
          field("description", "Description", "textarea"),
        ],
        "Save transaction",
        async (data) => {
          const t = await send("/finance", { ...data, type });
          await financialSummary();
          showLedger("transactions");
          modal(
            "Transaction recorded",
            t.receipt,
            button("Print / Save PDF", () => printReceipt(t))
          );
        }
      );
    }
    return stack(
      horizontal(
        "This month",
        row(
          button("Record income", () => add("Income")),
          button("Add expense", () => add("Expense"), "")
        )
      ),
      el(
        "div",
        "stats",
        ...[
          ["Collected income", f.income],
          ["Expenses", f.expenses],
          ["Net profit", f.profit],
          ["All outstanding", f.pending],
          ["Today", f.today],
          ["Last month income", f.last],
          ["Change from last month", f.income - f.last],
          ["Locker fees included", f.locker],
        ].map(([label, n]) => card("", el("small", "", label), el("h2", "", cash(n))))
      )
    );
  });
}
function showLedger(kind) {
  ledger.replaceChildren(
    tabs({ transactions: "Transactions", pending: "Pending payments" }, kind, showLedger)
  );
  if (kind === "pending")
    ledger.append(reportView("bookings", { pending: true }), reportView("fines", { pending: true }));
  else ledger.append(reportView("transactions", { categoryFilter }));
}
start(() => {
  showLedger(params.has("pending") ? "pending" : "transactions");
  financialSummary();
  return stack(totals, ledger);
});
