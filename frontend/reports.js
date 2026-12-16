const periods = [
  "This month",
  "Today",
  "Last 7 days",
  "Last 30 days",
  "Last month",
  "This year",
  "Custom",
  "All dates",
];
function dateRange(period) {
  const d = new Date(today());
  const shifted = (n) => new Date(+d + n * 86400000).toISOString().slice(0, 10);
  const month = (n) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1));
  if (period === "Today") return [today(), today()];
  if (period === "Last 7 days") return [shifted(-6), today()];
  if (period === "Last 30 days") return [shifted(-29), today()];
  if (period === "Last month")
    return [
      month(-1).toISOString().slice(0, 10),
      new Date(+month(0) - 86400000).toISOString().slice(0, 10),
    ];
  if (period === "This month") return [month(0).toISOString().slice(0, 10), today()];
  if (period === "This year") return [today().slice(0, 4) + "-01-01", today()];
  return ["", ""];
}
function dates(period) {
  const [from, to] = dateRange(period);
  const select = field("period", "Period", periods, period);
  const start = field("from", "From", "date", from),
    end = field("to", "To", "date", to);
  select.lastChild.oninput = () => {
    const [a, b] = dateRange(select.lastChild.value);
    start.lastChild.value = a;
    end.lastChild.value = b;
  };
  start.lastChild.oninput = end.lastChild.oninput = () => (select.lastChild.value = "Custom");
  return [select, start, end];
}
const reports = {
  fines: {
    name: "Fines",
    headers: ["Member", "Title", "Due", "Late days", "Fine", "Paid", "Waived", "Unpaid", "State"],
    cells: (i) => [
      i.memberName,
      i.bookTitle,
      shortDate(i.dueDate, i.policy?.timeZone),
      i.daysLate,
      cash(i.finePaise),
      cash(i.paidPaise),
      cash(i.waivedPaise),
      cash(i.balance),
      i.state,
    ],
    sort: ["issueDate", "dueDate", "balance", "bookTitle"],
  },
  loans: {
    name: "Borrowing history",
    headers: ["Book", "Member", "Issued", "Due", "Returned", "Status"],
    cells: (i) => [
      i.bookTitle,
      i.memberName,
      shortDate(i.issueDate),
      shortDate(i.dueDate, i.policy?.timeZone),
      shortDate(i.returnDate),
      i.status,
    ],
    sort: ["issueDate", "dueDate", "bookTitle"],
  },
  overdue: {
    name: "Overdue books",
    headers: ["Title", "Member", "Due", "Late days", "Balance"],
    cells: (i) => [
      i.bookTitle,
      i.memberName,
      shortDate(i.dueDate, i.policy?.timeZone),
      i.daysLate,
      cash(i.balance),
    ],
    sort: ["dueDate", "balance"],
  },
  bookings: {
    name: "Seat memberships",
    headers: ["Member", "Chair", "Plan", "From", "To", "Status", "Balance"],
    cells: (b) => [
      b.memberName,
      b.chairNo,
      b.planType,
      civil(b.startDate),
      civil(b.endDate),
      b.status,
      cash(b.balance),
    ],
    sort: ["startDate", "endDate", "memberName", "chairNo"],
  },
  attendance: {
    name: "Attendance",
    headers: ["Member", "Seat", "Entry", "Exit", "Minutes"],
    cells: (e) => [
      e.memberName,
      e.chairNo,
      stamp(e.entryTime),
      stamp(e.exitTime),
      e.duration == null ? "Open" : Math.round(e.duration / 60000),
    ],
    sort: ["entryTime", "duration", "memberName"],
  },
  inventory: {
    name: "Inventory",
    headers: ["Title", "Author", "ISBN", "Total", "Available"],
    cells: (b) => [b.title, b.author, b.isbn, b.totalCopies, b.availableCopies],
    sort: ["title", "availableCopies", "createdAt"],
  },
  damage: {
    name: "Lost and damaged",
    headers: ["Title", "ISBN", "Barcode", "Condition"],
    cells: (b) => [b.title, b.isbn, b.copies.code, b.copies.status],
    sort: ["title", "createdAt"],
  },
  transactions: {
    name: "Transactions",
    headers: ["Date", "Receipt", "Type", "Category", "Title", "Amount", "Method", "Recorded by"],
    cells: (t) => [
      stamp(t.at),
      t.receipt,
      t.type,
      t.category,
      t.title,
      cash(t.portion ?? t.amount),
      t.method,
      t.actor,
    ],
    sort: ["at", "amount", "category"],
  },
};
reports.collections = { ...reports.transactions, name: "Fine collections" };
function reportView(kind, categories = [], pending = false) {
  const spec = reports[kind];
  const finance = kind === "transactions";
  const filters = options([
    ...dates(finance ? params.get("period") || "This month" : "All dates"),
    field("q", "Search", "search"),
    field("sort", "Sort by", spec.sort),
    field("order", "Order", [
      ["desc", "Descending"],
      ["asc", "Ascending"],
    ]),
  ]);
  if (finance || kind === "collections")
    filters.append(field("method", "Method", [["", "All methods"], ...methods]));
  if (finance)
    filters.append(
      field("category", "Category", [["", "All categories"], ...categories], params.get("category")),
      field("type", "Type", [["", "All"], "Income", "Expense", "Refund"], params.get("type"))
    );
  if (kind === "fines")
    filters.append(
      field("state", "Status", [["", "All"], "Paid", "Unpaid", "Partial", "Waived", "Review"])
    );
  if (kind === "bookings" && !pending)
    filters.append(
      field("status", "Status", [["", "All"], "active", "paused", "expired", "cancelled"])
    );
  const hidden = field("kind", "", "hidden", kind);
  hidden.hidden = true;
  filters.append(hidden);
  if (pending) {
    const flag = field("pending", "", "hidden", "1");
    flag.hidden = true;
    filters.append(flag);
  }
  const view = paged("/reports", filters, (data, reload) => {
    const controls = ["fines", "transactions", "collections"].includes(kind);
    const rows = data.items.map((item) => {
      const cells = spec.cells(item);
      if (kind === "fines") {
        const path = "/issues/" + item._id;
        if (item.state === "Review") {
          cells.push(
            me.role === "admin"
              ? button(
                  "Review",
                  () =>
                    ask(
                      "Verify historical fine",
                      [
                        el(
                          "p",
                          "muted",
                          "The previous system did not record a fine payment. Check the original receipt before confirming."
                        ),
                        field(
                          "status",
                          "Verified status",
                          [
                            ["", "Choose status"],
                            ["paid", "Previously paid"],
                            ["unpaid", "Unpaid"],
                          ],
                          "",
                          true
                        ),
                        field("date", "Actual payment date if paid", "date"),
                        field("method", "Original method if paid", methods),
                      ],
                      "Reconcile",
                      async (b) => {
                        await send(path + "/reconcile", b);
                        await reload();
                      }
                    ),
                  "small ghost"
                )
              : "Admin review"
          );
          return cells;
        }
        cells.push(
          item.balance
            ? row(
                button(
                  "Collect",
                  () => payment("Fine payment", path + "/payment", item.balance, reload),
                  "small"
                ),
                me.role === "admin"
                  ? button(
                      "Waive",
                      () =>
                        ask(
                          "Waive fine",
                          [
                            field("amount", "Amount in INR", "number", item.balance / 100, true),
                            field("reason", "Reason", "text", "", true),
                          ],
                          "Approve waiver",
                          async (b) => {
                            await send(path + "/waive", b);
                            await reload();
                          }
                        ),
                      "small ghost"
                    )
                  : null
              )
            : "—"
        );
      } else if (controls)
        cells.push(
          row(
            button("Receipt", () => printReceipt(item), "small ghost"),
            finance && !item.portion && item.type === "Income" && item.refunded < item.amount
              ? button(
                  "Refund",
                  () =>
                    ask(
                      "Record refund",
                      [
                        field(
                          "amount",
                          "Amount in INR",
                          "number",
                          (item.amount - item.refunded) / 100,
                          true
                        ),
                        field("method", "Method", methods),
                      ],
                      "Record refund",
                      async (data) => {
                        await send("/finance/" + item._id + "/refund", data);
                        await reload();
                        await financialSummary();
                      }
                    ),
                  "small ghost"
                )
              : null
          )
        );
      return cells;
    });
    const summary =
      finance || kind === "collections"
        ? "Income after refunds " +
          cash(data.income || 0) +
          " · Expenses " +
          cash(data.expenses || 0) +
          " · Net " +
          cash((data.income || 0) - (data.expenses || 0))
        : kind === "attendance"
          ? Math.round((data.duration || 0) / 60000) + " completed minutes"
          : kind === "fines"
            ? "Collected " + cash(data.paid || 0) + " · Outstanding " + cash(data.pending || 0)
            : "";
    return stack(
      summary ? el("strong", "", summary) : null,
      table([...spec.headers, ...(controls ? ["Actions"] : [])], rows)
    );
  });
  const exports = row(
    ...["CSV", "Excel", "PDF"].map((format) =>
      button(
        format === "PDF" ? "Print / Save PDF" : format,
        async () => {
          const q = query(filters);
          const data = await allPages("/reports", q);
          const label = [spec.name, q.get("from"), q.get("to")].filter(Boolean).join(" ");
          await exportRows(label, spec.headers, data.map(spec.cells), format);
        },
        "ghost small"
      )
    )
  );
  return card(
    "",
    horizontal(pending ? "Pending " + spec.name.toLowerCase() : spec.name, exports),
    el(
      "small",
      "muted",
      spec.sort.includes("issueDate") || kind === "overdue"
        ? "Date filters use the issue date."
        : kind === "inventory" || kind === "damage"
          ? "Date filters use the title creation date."
          : "Dates follow " + settings.timeZone + "."
    ),
    view.node
  );
}
