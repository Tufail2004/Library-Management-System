function metric(label, value, tone, symbol, href, secondary) {
  const primary = link(el("span", "", label), href, tone);
  primary.prepend(el("div", "tile", icon(symbol)));
  primary.append(el("strong", "num", value));
  return el(
    "section",
    "stat",
    primary,
    ...secondary.map(([text, n, path, color]) => {
      const a = link(el("span", "", text), path, "line " + (color || ""));
      a.append(el("b", "", n));
      return a;
    })
  );
}
function overview({ stock: b, loans: l, seats: s, finance: f }) {
  const groups = [
    metric("Book titles", b.titles, "blue", "book-open", "books.html", [
      ["Physical copies", b.copies, "books.html"],
      ["Available", b.available, "books.html?stock=in", "green"],
      ["Issued", l.open[0]?.n || 0, "issue.html", "indigo"],
      ["Overdue", l.overdue[0]?.n || 0, "issue.html?status=overdue", "red"],
      ["Out of stock", b.out, "books.html?stock=out", "amber"],
    ]),
    metric("Occupied seats", s.chairsBookedNow, "orange", "armchair", "seats.html?status=Occupied", [
      ["Total seats", s.total, "seats.html"],
      ["Available", s.chairsFreeNow, "seats.html?status=Available", "green"],
      ["Reserved", s.reserved, "seats.html?status=Reserved", "amber"],
      ["Present now", s.sittingNow, "seats.html?tab=attendance", "teal"],
      ["Booked capacity", Math.round((s.chairsBookedNow / s.total) * 100) + "%", "seats.html"],
    ]),
    metric("Admissions", s.totalAdmissions, "blue", "users", "seats.html?tab=admissions&filter=all", [
      ["Active", s.active, "seats.html?tab=admissions&filter=active", "green"],
      ["Expired", s.expired, "seats.html?tab=admissions&filter=expired", "red"],
      ["Expiring in 3 days", s.soon, "seats.html?tab=admissions&filter=soon", "amber"],
      ["Renewal requests", l.requests, "issue.html?requests=1", "indigo"],
      ["Waiting list", s.waiting, "seats.html?tab=waiting"],
    ]),
  ];
  if (f)
    groups.push(
      metric("Monthly income", cash(f.income), "emerald", "indian-rupee", "finance.html", [
        ["Collected today", cash(f.today), "finance.html?period=Today"],
        ["Payment pending", cash(f.pending), "finance.html?pending=1", "red"],
        ["Expenses", cash(f.expenses), "finance.html?type=Expense"],
        ["Net profit", cash(f.profit), "finance.html", f.profit < 0 ? "red" : "green"],
        ["Fines collected", cash(f.fines), "finance.html?category=Book+fines"],
      ])
    );
  return el("div", "stats" + (f ? "" : " three"), ...groups);
}
function quickActions() {
  return el(
    "nav",
    "quick",
    ...[
      ["Add book", "books.html?new=1", "book-plus"],
      ["Add member", "members.html?new=1", "user-plus"],
      ["Issue book", "issue.html?new=1", "book-up"],
      ["Return book", "issue.html?return=1", "book-down"],
      ["New admission", "seats.html?tab=new", "armchair"],
      ["Scan barcode", "issue.html?scan=1", "scan-barcode"],
    ].map(([name, path, symbol], index) => link(name, path, index === 2 ? "btn" : "ghost", symbol))
  );
}
function dashboardReport(data) {
  const { stock, alerts, loans, seats } = data;
  const needs = loans.attention.map((i) =>
    link(
      i.bookTitle +
        " · " +
        i.memberName +
        " · " +
        (i.daysLate ? cash(i.balance) + " overdue" : "Due " + shortDate(i.dueDate, i.policy?.timeZone)),
      "issue.html?q=" + encodeURIComponent(i.copyCode || i.bookTitle),
      "line"
    )
  );
  for (const b of alerts)
    needs.push(
      link(
        b.title + " · " + (b.availableCopies ? b.availableCopies + " left" : "Out of stock"),
        "books.html?id=" + b._id,
        "line"
      )
    );
  const expiring = seats.expiringSoon.map((b) =>
    link(
      b.memberName + " · Chair " + b.chairNo + " · " + civil(b.endDate),
      "seats.html?tab=admissions&filter=soon",
      "line"
    )
  );
  return stack(
    overview(data),
    !stock.titles
      ? card(
          "Start your catalogue",
          "Create a title and print labels for its copies.",
          row(link("Add book", "books.html?new=1", "btn"))
        )
      : null,
    grid(
      card(
        "Needs attention",
        ...(needs.length ? needs : ["No low stock or returns due in the next day."])
      ),
      card(
        "Admissions expiring soon",
        ...(expiring.length ? expiring : ["No admissions end in the next three days."])
      )
    ),
    card(
      "Recently issued",
      table(
        ["Title", "Member", "Copy", "Issued", "Due", "Status"],
        loans.recent.map((i) => [
          i.bookTitle,
          i.memberName,
          i.copyCode,
          shortDate(i.issueDate),
          shortDate(i.dueDate, i.policy?.timeZone),
          pill(i.daysLate ? "Overdue" : "Issued", i.daysLate ? "red" : "indigo"),
        ]),
        "No open loans."
      )
    )
  );
}
function loadDashboard(prepared) {
  const report = stack();
  let initial = prepared;
  render(report, async () => {
    const request = initial || apiRequest("/reports/dashboard");
    initial = null;
    return dashboardReport(await request);
  });
  return stack(
    horizontal(
      "Quick actions",
      link("Analytics", "fines.html?kind=charts", "report-link", "chart-column")
    ),
    quickActions(),
    report
  );
}
start(loadDashboard, () => apiRequest("/reports/dashboard"));
