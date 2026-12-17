const target = stack();
function personal() {
  const categories = ["Books", "Membership", "Payments", "Requests", "Stock", "Seats"];
  const controls = categories.map((name) => {
    const input = field(name, name, "checkbox");
    input.lastChild.checked = !me.muted.includes(name);
    return input;
  });
  return grid(
    stack(
      card("Appearance", themeControl()),
      card(
        "Notification preferences",
        el("p", "muted", "Select the in-app notifications you want to receive."),
        form([grid(...controls)], "Save preferences", async (data) => {
          const muted = categories.filter((k) => !data[k]);
          await send("/account/preferences", { muted }, "PUT");
          me.muted = muted;
          show("personal");
          toast("Preferences saved.");
        })
      )
    ),
    card(
      "Change password",
      form(
        [
          field("current", "Current password", "password", "", true),
          ...["password", "confirmation"].map((k, i) =>
            field(
              k,
              i ? "Confirm password" : "New password (10 or more characters)",
              "password",
              "",
              true
            )
          ),
        ],
        "Change and sign out",
        async (b) => {
          if (b.password !== b.confirmation) throw Error("Passwords differ.");
          await send("/account/password", b);
          signOut();
        }
      )
    )
  );
}
function users() {
  const roles = ["librarian", "admin"];
  const filters = options([field("q", "Search accounts", "search")]);
  const view = paged("/admin/users", filters, (data, refresh) =>
    table(
      ["Username", "Role", "Status", "Actions"],
      data.items.map((u) => {
        const path = "/admin/users/" + u._id;
        const edit = () =>
          ask(
            "Manage account",
            [
              field("role", "Role", roles, u.role),
              field(
                "disabled",
                "Access",
                [
                  ["no", "Enabled"],
                  ["yes", "Disabled"],
                ],
                u.disabled ? "yes" : "no"
              ),
            ],
            "Update account",
            async (data) => {
              await send(path, { ...data, disabled: data.disabled === "yes" }, "PUT");
              await refresh();
            }
          );
        return [
          u.username,
          u.role,
          u.disabled ? "Disabled" : "Enabled",
          u.username !== me.username ? button("Manage", edit, "small ghost") : null,
        ];
      })
    )
  );
  const create = () =>
    ask(
      "Create staff account",
      [
        field("username", "Username", "text", "", true),
        field("email", "Email", "email"),
        field("role", "Role", roles),
        field("password", "Password (10 or more characters)", "password", "", true),
      ],
      "Create account",
      async (data) => {
        await send("/admin/users", data);
        await view.load();
      }
    );
  return card("Accounts", row(button("Add staff", create, "")), view.node);
}
function logs() {
  const filters = options([
    field("q", "Action, record or username", "search"),
    field("from", "From", "date"),
    field("to", "To", "date"),
  ]);
  const view = paged("/admin/logs", filters, (data) =>
    table(
      ["Time", "User", "Action", "Record", "Details"],
      data.items.map((a) => [stamp(a.at), a.actor, a.action, a.record, a.detail])
    )
  );
  return card("Activity log", view.node);
}
async function saveSettings(patch) {
  settings = await send("/admin/settings", { ...settings, ...patch }, "PUT");
  toast("Settings saved.");
}
function library() {
  const input = (k, label, type = "text") => field(k, label, type, settings[k]);
  const labels = {
    days: "Loan days",
    maxBooks: "Borrowing limit",
    renewals: "Renewal limit",
    holdDays: "Reservation days",
    capacity: "Total seats",
    lockers: "Lockers",
  };
  return card(
    "Library and policies",
    form(
      [
        grid(
          input("name", "Library name"),
          input("logo", "Logo URL", "url"),
          input("address", "Address"),
          input("phone", "Phone"),
          input("email", "Email", "email"),
          input("timeZone", "Business time zone"),
          input("currency", "Currency", ["INR"]),
          input("opening", "Opening time", "time"),
          input("closing", "Closing time", "time")
        ),
        el(
          "small",
          "muted",
          "Matching opening and closing times mean 24-hour access. Policy changes apply to new loans."
        ),
        grid(
          ...Object.entries(labels).map(([k, l]) => input(k, l, "number")),
          field("fine", "Fine per late day in INR", "number", settings.finePaise / 100, true),
          field("locker", "Locker fee in INR", "number", settings.lockerPaise / 100, true)
        ),
        field(
          "holidayDates",
          "Holidays · one YYYY-MM-DD per line",
          "textarea",
          settings.holidays.join("\n")
        ),
      ],
      "Save settings",
      async (b) => {
        const { fine, locker, holidayDates, ...data } = b;
        await saveSettings({
          ...data,
          finePaise: Math.round(fine * 100),
          lockerPaise: Math.round(locker * 100),
          holidays: holidayDates.trim().split(/\s+/).filter(Boolean),
        });
        const brand = $(".sidebar .brand");
        brand.firstElementChild.replaceWith(libraryLogo());
        brand.querySelector("span").textContent = settings.name;
        $(".topbar time").textContent = shortDate(new Date());
        show("library");
      }
    )
  );
}
function configureSeats() {
  const plan = (p = {}) =>
    ask(
      "Membership plan",
      [
        grid(
          field("key", "Unique plan key", "text", p.key, true),
          field("name", "Shift or plan name", "text", p.name, true),
          field("period", "Period", ["Daily", "Weekly", "Monthly", "Quarterly", "Annual"], p.period),
          field("hours", "Hours per day", "number", p.hours, true),
          field("start", "Default start", "time", p.start),
          field("price", "Price in INR", "number", (p.pricePaise || 0) / 100, true)
        ),
      ],
      "Save plan",
      async (data) => {
        await saveSettings({
          plans: [
            ...settings.plans.filter((i) => i.key !== p.key),
            { ...data, pricePaise: Math.round(data.price * 100) },
          ],
        });
        show("seats");
      }
    );
  const seat = (c = {}) =>
    ask(
      "Seat details",
      [
        grid(
          field("no", "Seat number", "number", c.no, true),
          field("label", "Display label", "text", c.label),
          field("floor", "Floor", "text", c.floor),
          field("room", "Room", "text", c.room),
          field(
            "status",
            "Status",
            [["", "Use bookings"], "Reserved", "Unavailable", "Maintenance"],
            c.status
          )
        ),
      ],
      "Save seat",
      async (data) => {
        await saveSettings({ seats: [...settings.seats.filter((i) => i.no !== c.no), data] });
        show("seats");
      }
    );
  return stack(
    card(
      "Plans and shifts",
      row(button("Add plan", () => plan(), "")),
      table(
        ["Name", "Period", "Start", "Hours", "Price", "Edit"],
        settings.plans.map((p) => [
          p.name,
          p.period,
          p.start || "Flexible",
          p.hours,
          cash(p.pricePaise),
          button("Edit", () => plan(p), "small ghost"),
        ])
      )
    ),
    card(
      "Rooms and seats",
      row(button("Configure seat", () => seat(), "")),
      table(
        ["Seat", "Label", "Floor", "Room", "Status", "Edit"],
        settings.seats.map((c) => [
          c.no,
          c.label,
          c.floor,
          c.room,
          c.status || "Use bookings",
          button("Edit", () => seat(c), "small ghost"),
        ]),
        "All seats use default numbers and booking status."
      )
    )
  );
}
function show(tab) {
  const names = { personal: "Preferences" };
  if (me.role === "admin")
    Object.assign(names, {
      library: "Library and policies",
      seats: "Seats and shifts",
      users: "Staff accounts",
      logs: "Activity log",
      exports: "Data export",
    });
  const pages = {
    personal,
    library,
    seats: configureSeats,
    users,
    logs,
    exports: () =>
      card(
        "Data export",
        ...["inventory", "bookings", "loans", "fines", "attendance"].map((k) =>
          link("Export " + k, "fines.html?kind=" + k)
        ),
        link("Export financial statements", "finance.html"),
        button("Export member directory (CSV)", () =>
          dialogConfirm(
            "Export member contacts?",
            "This file contains personal data. Store it in a restricted location.",
            "Download",
            async () => {
              const members = await allPages("/members", new URLSearchParams());
              const fields = ["memberId", "name", "phone", "email", "course", "joinedDate", "expiry"];
              await exportRows(
                "Members",
                fields,
                members.map((m) => fields.map((k) => m[k]))
              );
            }
          )
        )
      ),
  };
  target.replaceChildren(tabs(names, tab, show), pages[tab]());
}
start(() => {
  show("personal");
  return target;
});
