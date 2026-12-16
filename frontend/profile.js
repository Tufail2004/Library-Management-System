const memberFields = {
  name: "Name",
  memberId: "Member ID",
  email: "Email",
  phone: "Phone",
  address: "Address",
  course: "Department or course",
  emergency: "Emergency contact",
  photo: "Photo URL",
  joinedDate: "Joined",
  expiry: "Membership expiry",
};
function membership(m) {
  return m.inactive ? "Inactive" : m.expiry && m.expiry < today() ? "Expired" : "Active";
}
async function showProfile(id) {
  const {
    member: m,
    issuedBooks,
    totalFinePending,
  } = await apiRequest("/members/" + id);
  const badge = el(
    "section",
    "profile-card row",
    await qrCode("LIBMS:MEMBER:" + m._id),
    stack(
      el("h3", "", settings.name),
      m.photo ? Object.assign(el("img", "cover"), { src: m.photo, alt: "Member" }) : null,
      el("strong", "", m.name),
      m.memberId,
      m.expiry ? "Valid until " + civil(m.expiry) : membership(m)
    )
  );
  const details = el("dl");
  for (const [key, name] of Object.entries(memberFields))
    if (m[key] && key !== "photo")
      details.append(
        el("dt", "", name),
        el("dd", "", ["joinedDate", "expiry"].includes(key) ? civil(m[key]) : m[key])
      );
  const box = stack();
  const sections = {
    overview: "Overview",
    loans: "Books",
    bookings: "Seat membership",
    attendance: "Attendance",
    transactions: "Payments",
    fines: "Fines",
  };
  const view = stack();
  const select = (key) => {
    box.replaceChildren(tabs(sections, key, select), view);
    if (key === "overview") {
      view.replaceChildren(
        badge,
        row(
          button("Print card / Save PDF", () => printPage("Library card", badge.cloneNode(true))),
          pill(membership(m), membership(m) === "Active" ? "green" : "red")
        ),
        details,
        el("strong", "", issuedBooks.length + " books out · " + inr(totalFinePending) + " outstanding")
      );
      return;
    }
    const filters = options([field("kind", "", "hidden", key)]);
    filters.hidden = true;
    const data = paged("/members/" + id + "/history", filters, (page) => {
      const fields = {
        loans: [
          ["Book", "Copy", "Issued", "Due", "Status"],
          (i) => [
            i.bookTitle,
            i.copyCode,
            shortDate(i.issueDate),
            shortDate(i.dueDate, i.policy?.timeZone),
            i.status,
          ],
        ],
        bookings: [
          ["Chair", "Shift", "Valid from", "Expires", "Status", "Due"],
          (b) => [
            b.chairNo,
            b.startTime + " – " + b.endTime,
            civil(b.startDate),
            civil(b.endDate),
            b.status,
            cash(b.balance),
          ],
        ],
        attendance: [
          ["Seat", "In", "Out", "Minutes"],
          (e) => [
            e.chairNo,
            stamp(e.entryTime),
            stamp(e.exitTime),
            e.duration == null ? "Open" : Math.round(e.duration / 60000),
          ],
        ],
        transactions: [
          ["Date", "Type", "Amount", "Receipt"],
          (t) => [
            stamp(t.at),
            t.type + " · " + t.category,
            cash(t.amount),
            button(t.receipt, () => printReceipt(t), "small ghost"),
          ],
        ],
        fines: [
          ["Book", "Assessed", "Paid", "Outstanding", "Status"],
          (i) => [i.bookTitle, cash(i.finePaise), cash(i.paidPaise), cash(i.balance), amountStatus(i)],
        ],
      };
      const [headers, cells] = fields[key];
      return stack(
        key === "attendance" ? Math.round((page.duration || 0) / 60000) + " minutes completed" : null,
        table(headers, page.items.map(cells))
      );
    });
    view.replaceChildren(data.node);
  };
  select("overview");
  return modal(m.name, box);
}
