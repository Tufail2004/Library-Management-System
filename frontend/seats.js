const sections = {
  map: "Seat map",
  admissions: "Admissions",
  new: "New admission",
  attendance: "Attendance",
  waiting: "Waiting list",
  lockers: "Lockers",
  reports: "Reports",
};
const plans = () =>
  settings.plans.map((p) => [p.key, p.name + " · " + p.period + " · " + cash(p.pricePaise)]);
const seatLabel = (no) => settings.seats.find((c) => c.no === no)?.label || "Seat " + no;
const seatColor = {
  Available: "green",
  Occupied: "blue",
  Reserved: "amber",
  Maintenance: "grey",
  Unavailable: "red",
};
let occupancyTimer;
const panel = stack();
const navigation = stack();
function selectSeatTab(tab, initial = {}) {
  clearInterval(occupancyTimer);
  if (!Object.hasOwn(sections, tab)) tab = "map";
  navigation.replaceChildren(tabs(sections, tab, selectSeatTab));
  const screens = {
    map: seatMap,
    admissions: () => admissions(false),
    new: () => newAdmission(initial),
    attendance,
    waiting,
    lockers: () => admissions(true),
    reports: seatReports,
  };
  return render(panel, screens[tab]);
}
function seatMap() {
  const filters = options([
    field("date", "Date", "date", today()),
    field(
      "time",
      "Time",
      "time",
      new Date().toLocaleTimeString("en-GB", {
        timeZone: settings.timeZone,
        hour: "2-digit",
        minute: "2-digit",
      })
    ),
    field("status", "Show", [["", "All seats"], ...Object.keys(seatColor)], params.get("status")),
  ]);
  const output = stack();
  const load = () =>
    render(output, async () => {
      const q = query(filters);
      const data = await apiRequest("/seats/map?" + q);
      const seats = data.chairs.filter((c) => !q.get("status") || q.get("status") === c.status);
      const buttons = seats.map((c) => {
        const b = button(
          "",
          async () => {
            if (c.booking) return admissionDetail(c.booking, load);
            const d = modal(
              seatLabel(c.chairNo),
              c.status,
              [c.floor, c.room].filter(Boolean).join(" · ")
            );
            if (c.status === "Available")
              d.append(
                button(
                  "Book seat",
                  () => {
                    d.close();
                    selectSeatTab("new", {
                      chairNo: c.chairNo,
                      startDate: q.get("date"),
                      startTime: q.get("time"),
                    });
                  },
                  ""
                )
              );
          },
          "seat " + seatColor[c.status] + (c.present.length ? " present" : "")
        );
        b.append(
          el("strong", "", seatLabel(c.chairNo)),
          c.status,
          [c.floor, c.room].filter(Boolean).join(" · "),
          c.present.length ? "Present now" : ""
        );
        return b;
      });
      return stack(
        row(
          data.totalChairs +
            " seats · " +
            data.bookedNow +
            " booked · " +
            data.freeNow +
            " free · " +
            data.reserved +
            " reserved · " +
            data.sittingNow +
            " present now"
        ),
        row(...Object.entries(seatColor).map(([k, v]) => pill(k, v))),
        buttons.length ? el("div", "seat-grid", ...buttons) : "No matching seats."
      );
    });
  filters.append(button("Refresh", load));
  filters.onchange = load;
  load();
  return card("Seats by date and time", filters, output);
}
function newAdmission(initial) {
  const existing = memberPicker(initial);
  const type = field("planType", "Membership plan", plans(), initial.planType);
  const startTime = field(
    "startTime",
    "Start time",
    "time",
    initial.startTime || settings.plans[0].start || settings.opening,
    true
  );
  const endTime = field("endTime", "Custom end (optional)", "time");
  const startDate = field("startDate", "Start date", "date", initial.startDate || today(), true);
  const chair = field("chairNo", "Available seat", [["", "Choose a seat"]], "", true);
  const locker = field("lockerNo", "Locker · " + cash(settings.lockerPaise), [
    ["", "No locker"],
    ...Array.from({ length: settings.lockers }, (_, i) => [i + 1, "Locker " + (i + 1)]),
  ]);
  const discount = field("discount", "Discount in INR", "number", 0);
  const paid = field("amountPaid", "Collected now in INR", "number", 0);
  const preview = el("p", "muted");
  const name = field("name", "New member name", "text", initial.name || "");
  const phone = field("phone", "Phone", "tel", initial.phone || "");
  const f = form(
    [
      grid(existing, stack(name, phone)),
      grid(type, startDate, startTime, endTime, chair, locker),
      grid(discount, paid, field("paymentMethod", "Payment method", methods)),
      preview,
    ],
    "Save admission",
    async (data) => {
      if (data.member && data.name) throw Error("Choose an existing member or enter a new one.");
      if (!data.member && !data.name) throw Error("Enter a member.");
      const saved = await send("/seats/bookings", {
        ...data,
        waiting: initial.waiting,
        newMember: data.name ? { name: data.name, phone: data.phone } : null,
      });
      selectSeatTab("admissions");
      modal(
        "Admission saved",
        saved.memberName + " · " + seatLabel(saved.chairNo),
        button("Print / Save PDF", () => admissionReceipt(saved))
      );
    }
  );
  let quote;
  function showPrice() {
    if (!quote) return;
    const result = quote;
    const price =
      Math.round(result.price * 100) +
      (locker.lastChild.value ? settings.lockerPaise : 0) -
      Math.round(Number(discount.lastChild.value) * 100);
    preview.textContent =
      result.startTime +
      " – " +
      result.endTime +
      " · Through " +
      civil(result.endDate) +
      " · Total " +
      cash(price) +
      " · Outstanding " +
      cash(price - Math.round(Number(paid.lastChild.value) * 100));
  }
  let version = 0;
  const refresh = async () => {
    const n = ++version;
    quote = null;
    const selected = chair.lastChild.value || initial.chairNo;
    chair.lastChild.replaceChildren(new Option("Loading…", ""));
    try {
      const q = new URLSearchParams();
      for (const k of ["planType", "startDate", "startTime", "endTime"])
        q.set(k, f.elements.namedItem(k).value);
      const result = await apiRequest("/seats/available?" + q);
      if (n !== version) return;
      const seats = result.freeChairs;
      chair.lastChild.replaceChildren(
        new Option(seats.length ? "Choose a seat" : "No seats available", ""),
        ...seats.map((i) => new Option(seatLabel(i), i))
      );
      if (seats.includes(Number(selected))) chair.lastChild.value = selected;
      quote = result;
      showPrice();
    } catch (e) {
      if (n !== version) return;
      preview.textContent = e.message;
      chair.lastChild.replaceChildren(new Option("Check date and plan", ""));
    }
  };
  type.lastChild.onchange = () => {
    const plan = settings.plans.find((p) => p.key === type.lastChild.value);
    if (plan.start) startTime.lastChild.value = plan.start;
    endTime.lastChild.value = "";
  };
  for (const input of [locker, discount, paid]) input.addEventListener("input", showPrice);
  for (const input of [type, startDate, startTime, endTime]) input.addEventListener("change", refresh);
  refresh();
  return card(
    "New admission",
    el(
      "p",
      "muted",
      "Select an existing member or enter a new name. Leave the end time empty to use plan hours."
    ),
    f
  );
}
function admissionReceipt(b) {
  printPage(
    "Admission " + b.memberId,
    stack(
      el("h1", "", settings.name),
      el("h2", "", "Admission statement"),
      b._id,
      b.memberName + " · " + b.memberId,
      seatLabel(b.chairNo) + " · " + b.planType + " · " + b.startTime + " – " + b.endTime,
      civil(b.startDate) + " – " + civil(b.endDate),
      b.lockerNo ? "Locker " + b.lockerNo : null,
      "Charged " + cash(b.chargePaise) + " · Paid " + cash(b.paidPaise),
      b.status
    )
  );
}
function admissions(lockers) {
  const filters = options([
    field("q", "Search name, member ID, seat or locker", "search"),
    field(
      "filter",
      "View",
      lockers
        ? [["lockers", "Allocated lockers"]]
        : [
            ["all", "All admissions"],
            ["active", "Active"],
            ["soon", "Expiring soon"],
            ["pending", "Payment pending"],
            ["paused", "Paused"],
            ["expired", "Expired"],
            ["trial", "Trial"],
            ["cancelled", "Cancelled"],
          ],
      params.get("filter") || "all"
    ),
  ]);
  const view = paged("/seats/bookings", filters, (data, load) =>
    table(
      ["Member", "Seat", "Locker", "Daily slot", "Plan", "Expires", "Status", "Due", "Actions"],
      data.items.map((b) => [
        link(b.memberName, "members.html?id=" + b.member),
        seatLabel(b.chairNo),
        b.lockerNo || "—",
        b.startTime + " – " + b.endTime,
        b.planType,
        civil(b.endDate),
        pill(b.status, b.status === "active" ? "green" : "amber"),
        b.status === "cancelled" ? "—" : cash(b.chargePaise - b.paidPaise),
        button("Manage", () => admissionDetail(b, load), "ghost small"),
      ]),
      "No admissions in this view."
    )
  );
  return card(lockers ? settings.lockers + " configured lockers" : "Admissions", view.node);
}
async function admissionDetail(item, load) {
  const path = "/seats/bookings/" + item._id;
  const b = await apiRequest(path);
  const controls = row();
  const d = modal(
    b.memberName + " · " + seatLabel(b.chairNo),
    b.status + " · " + b.planType + " · " + b.startTime + " – " + b.endTime,
    civil(b.startDate) +
      " – " +
      civil(b.endDate) +
      " · " +
      Math.max(0, (Date.parse(b.endDate) - Date.parse(today())) / 86400000) +
      " days left",
    b.lockerNo ? "Locker " + b.lockerNo : null,
    "Charged " + cash(b.chargePaise) + " · Paid " + cash(b.paidPaise),
    controls
  );
  async function done() {
    d.close();
    await load();
  }
  const action = (label, key, fields = []) =>
    controls.append(
      button(label, () =>
        ask(
          label,
          [b.memberName + " · " + seatLabel(b.chairNo), ...fields],
          "Confirm",
          async (data) => {
            await send(key ? path + "/" + key : path, data, key ? "POST" : "PUT");
            await done();
            toast("Admission updated.");
          }
        )
      )
    );
  if (b.status !== "cancelled") {
    if (b.status !== "paused") action("Renew", "renew");
    if (b.chargePaise > b.paidPaise)
      controls.append(
        button(
          "Record payment",
          () => payment("Record payment", path + "/payment", b.chargePaise - b.paidPaise, done),
          ""
        )
      );
    if (b.status === "paused") action("Resume", "resume");
    if (b.status === "active") {
      action("Pause", "pause", [field("days", "Leave days", "number", 1, true)]);
      action("Transfer or change time", "", [
        field("chairNo", "Seat number", "number", b.chairNo, true),
        field("startTime", "Start time", "time", b.startTime, true),
      ]);
      controls.append(
        button("Check in", async () => {
          const result = await send("/seats/entries/start", { bookingId: b._id });
          await done();
          toast(result.warning || "Checked in.");
        })
      );
    }
    if (b.status !== "expired") action("Cancel admission", "cancel");
  }
  controls.append(
    button("Statement", () => admissionReceipt(b)),
    button("Print seat ID", async () => {
      const qr = await qrCode("LIBMS:MEMBER:" + b.member);
      printPage(
        "Seat ID",
        stack(
          settings.name,
          qr,
          b.memberName + " · " + b.memberId,
          seatLabel(b.chairNo) + " · " + b.startTime + " – " + b.endTime,
          "Expires " + civil(b.endDate),
          b.lockerNo ? "Locker " + b.lockerNo : null
        )
      );
    }),
    button("Copy reminder", async () => {
      await navigator.clipboard.writeText(
        "Hello " +
          b.memberName +
          ", your admission for " +
          seatLabel(b.chairNo) +
          " ends on " +
          civil(b.endDate) +
          ". Please renew to keep your seat."
      );
      toast("Reminder copied.");
    })
  );
  d.append(
    table(
      ["Action", "Recorded", "Seat", "End date"],
      b.history.map((h) => [h.action, stamp(h.at), h.chairNo, civil(h.endDate)])
    ),
    link("Member profile and receipts", "members.html?id=" + b.member)
  );
}
function attendance() {
  const open = stack();
  const filters = options([
    field("from", "From", "date", today()),
    field("to", "To", "date", today()),
    field("order", "Order", [
      ["desc", "Newest"],
      ["asc", "Oldest"],
    ]),
  ]);
  const history = paged("/seats/entries", filters, (data, load) =>
    table(
      ["Student", "Seat", "Entry", "Exit", "Minutes", "Review"],
      data.items.map((e) => [
        e.memberName,
        e.chairNo,
        stamp(e.entryTime),
        stamp(e.exitTime),
        e.exitTime ? Math.round((Date.parse(e.exitTime) - Date.parse(e.entryTime)) / 60000) : "Open",
        me.role === "admin" ? button("Correct", () => correct(e), "small ghost") : "—",
      ])
    )
  );
  function correct(e) {
    const local = (v) =>
      today(v) +
      "T" +
      new Date(v).toLocaleTimeString("en-GB", {
        timeZone: settings.timeZone,
        hour: "2-digit",
        minute: "2-digit",
      });
    ask(
      "Correct attendance",
      [
        field("start", "Entry · " + settings.timeZone, "datetime-local", local(e.entryTime), true),
        field("end", "Exit", "datetime-local", local(e.exitTime || new Date()), true),
        field("reason", "Reason", "text", "", true),
        ...e.corrections.map((c) => stamp(c.at) + " · " + c.reason),
      ],
      "Save correction",
      async (data) => {
        await send("/seats/entries/" + e._id, data, "PUT");
        await refresh();
      }
    );
  }
  async function refresh() {
    await Promise.all([loadOpen(), history.load()]);
  }
  let openPage = 1;
  function loadOpen(page = 1) {
    openPage = page;
    return render(open, async () => {
      const data = await apiRequest("/seats/sitting?page=" + page);
      return stack(
        horizontal("Open visits · " + data.total, button("Refresh", refresh)),
        table(
          ["Student", "Chair", "Entry", "Status", "Actions"],
          data.items.map((e) => {
            const stale = Date.now() - Date.parse(e.entryTime) > 86400000;
            return [
              e.memberName,
              e.chairNo,
              stamp(e.entryTime),
              stale
                ? pill("Review missed exit", "red")
                : e.outsideBookedTime
                  ? "Outside shift"
                  : "Present",
              row(
                button(
                  "Check out",
                  async () => {
                    await send("/seats/entries/" + e._id + "/leave");
                    await refresh();
                  },
                  "small"
                ),
                me.role === "admin" ? button("Correct", () => correct(e), "small ghost") : null
              ),
            ];
          }),
          "No open visits."
        ),
        pagination(data, loadOpen)
      );
    });
  }
  function scan(mode) {
    scanner(mode === "exit" ? "Check out" : "Check in", async (code) => {
      const result = await send("/seats/entries/start", { code, mode });
      await refresh();
      toast(result.warning || (mode === "exit" ? "Checked out." : "Checked in."));
    });
  }
  loadOpen();
  occupancyTimer = setInterval(() => {
    if (!document.hidden && !$("dialog[open]") && !open.contains(document.activeElement))
      loadOpen(openPage);
  }, 60000);
  return stack(
    card(
      "Attendance",
      row(
        button("Check in by ID or QR", () => scan("entry"), ""),
        button("Check out by ID or QR", () => scan("exit"))
      ),
      open
    ),
    card("Attendance history", history.node)
  );
}
function waiting() {
  const filters = options([field("q", "Search waiting list", "search")]);
  const waitingList = paged("/seats/waiting", filters, (data, load) =>
    table(
      ["Name", "Phone", "Plan", "Start", "Added", "Actions"],
      data.items.map((w) => [
        w.name,
        w.phone,
        w.planType,
        w.wantedStartTime,
        shortDate(w.addedDate),
        row(
          button(
            "Give seat",
            () =>
              selectSeatTab("new", {
                name: w.name,
                phone: w.phone,
                planType: w.planType,
                startTime: w.wantedStartTime,
                waiting: w._id,
              }),
            "small"
          ),
          button(
            "Remove",
            () =>
              dialogConfirm("Remove from waiting list?", w.name, "Remove", async () => {
                await send("/seats/waiting/" + w._id, {}, "DELETE");
                await load();
              }),
            "small ghost"
          )
        ),
      ])
    )
  );
  return card(
    "Waiting list",
    row(
      button(
        "Add to waiting list",
        () =>
          ask(
            "Waiting list",
            [
              field("name", "Name", "text", "", true),
              field("phone", "Phone", "tel"),
              field("planType", "Plan", plans()),
              field("wantedStartTime", "Start time", "time", "", true),
            ],
            "Save",
            async (data) => {
              await send("/seats/waiting", data);
              await waitingList.load();
            }
          ),
        ""
      )
    ),
    waitingList.node
  );
}
async function seatReports() {
  const report = await apiRequest("/seats/reports");
  return stack(
    grid(
      card(
        "Admission collections",
        table(
          ["Period", "Amount"],
          [
            ["This month", inr(report.thisMonthIncome)],
            ["Last month", inr(report.lastMonthIncome)],
            ["Pending", inr(report.pendingTotal)],
            ["Locker income", inr(report.lockerIncome)],
          ]
        )
      ),
      card(
        "Busiest booked hours",
        table(
          ["Hour", "Bookings"],
          report.busyTimes.map((x) => [x.time, x.count])
        )
      )
    ),
    card(
      "Current admissions by plan",
      table(
        ["Plan", "Members"],
        report.plans.map((p) => [p._id, p.n])
      ),
      link("Attendance and actual seat use", "fines.html?kind=attendance")
    )
  );
}
start(() => {
  selectSeatTab(params.get("tab"));
  return stack(navigation, panel);
});
