const charts = [];
function clearCharts() {
  while (charts.length) charts.pop().destroy();
}
function analytics() {
  const filters = options(dates("Last 30 days"));
  const output = stack();
  const load = () =>
    render(output, async () => {
      const q = query(filters);
      const [data, rankings, module] = await Promise.all([
        apiRequest("/reports/charts?" + q),
        apiRequest("/issues/reports?" + q),
        import("./charts.mjs"),
      ]);
      const cards = grid();
      const colors = getComputedStyle(document.documentElement);
      const color = (name) => colors.getPropertyValue("--" + name);
      function plot(title, series, currency = false) {
        const keys = [...new Set(series.flatMap(([, items]) => items.map((i) => i._id)))];
        if (!keys.length) {
          cards.append(card(title, el("p", "muted", "No activity in this period.")));
          return;
        }
        const canvas = el("canvas");
        canvas.role = "img";
        canvas.setAttribute("aria-label", title);
        const datasets = series.map(([label, items, key = "count"], index) => {
          const map = new Map(items.map((i) => [i._id, i[key]]));
          return {
            label,
            data: keys.map((k) => (map.get(k) || 0) / (currency ? 100 : 1)),
            backgroundColor: color(index ? "orange" : "teal"),
            borderRadius: 3,
          };
        });
        const values = keys.map((k, i) => [
          k,
          ...datasets.map((d) => (currency ? inr(d.data[i]) : d.data[i])),
        ]);
        const summary = el(
          "details",
          "",
          el("summary", "", "View data"),
          table(["Group", ...datasets.map((d) => d.label)], values)
        );
        cards.append(card(title, el("div", "chart", canvas), summary));
        const axis = {
          ticks: { color: color("muted"), precision: 0 },
          grid: { color: color("border") },
        };
        const chart = new module.default(canvas, {
          type: "bar",
          data: { labels: keys, datasets },
          options: {
            maintainAspectRatio: false,
            animation: false,
            color: color("text"),
            scales: { x: { ...axis, grid: { display: false } }, y: { ...axis, beginAtZero: true } },
            plugins: {
              tooltip: {
                callbacks: {
                  label: (i) => i.dataset.label + " · " + (currency ? inr(i.parsed.y) : i.parsed.y),
                },
              },
            },
          },
        });
        charts.push(chart);
      }
      clearCharts();
      if (data.monthly)
        plot(
          "Monthly revenue and expenses",
          [
            ["Revenue", data.monthly, "income"],
            ["Expenses", data.monthly, "expenses"],
          ],
          true
        );
      plot("Daily seat use", [["Distinct seats used", data.seats]]);
      plot("Book circulation", [
        ["Issued", data.issued],
        ["Returned", data.returned],
      ]);
      plot("Membership growth", [["New admissions", data.members]]);
      if (data.methods) plot("Payment methods", [["Payments", data.methods]]);
      plot("Peak study hours", [["Occupied seat-hours", data.hours]]);
      plot("Most borrowed books", [["Loans", data.books]]);
      cards.append(
        card(
          "Top readers",
          table(
            ["Reader", "Books"],
            rankings.topReaders.map((r) => [r.memberName, r.count])
          )
        )
      );
      return cards;
    });
  filters.oninput = debounce(load);
  load();
  return stack(card("Analytics", filters), output);
}
const content = stack();
function showReport(kind) {
  clearCharts();
  const choices = {
    ...Object.fromEntries(
      Object.entries(reports)
        .filter(([key]) => key !== "transactions")
        .map(([key, r]) => [key, r.name])
    ),
    charts: "Analytics",
  };
  if (!Object.hasOwn(choices, kind)) kind = "fines";
  content.replaceChildren(
    tabs(choices, kind, showReport),
    kind === "charts" ? analytics() : reportView(kind)
  );
}
new MutationObserver(() => {
  if (charts.length) $("main form")?.dispatchEvent(new Event("input"));
}).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
start(() => {
  showReport(params.get("kind"));
  return content;
});
