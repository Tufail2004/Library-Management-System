let members;
function editMember(m = {}) {
  const fields = Object.entries(memberFields)
    .filter(([k]) => k !== "memberId" || !m._id)
    .map(([key, name]) =>
      field(
        key,
        name + (key === "memberId" ? " (optional)" : ""),
        { email: "email", joinedDate: "date", expiry: "date", photo: "url", phone: "tel" }[key] ||
          "text",
        key === "joinedDate" ? m.joinedDate?.slice(0, 10) || today() : m[key],
        key === "name"
      )
    );
  fields.push(
    field(
      "inactive",
      "Membership",
      [
        ["false", "Active"],
        ["true", "Inactive"],
      ],
      String(!!m.inactive)
    )
  );
  ask(m._id ? "Edit member" : "Add member", [grid(...fields)], "Save member", async (data) => {
    const saved = await send("/members" + (m._id ? "/" + m._id : ""), data, m._id ? "PUT" : "POST");
    await members.load();
    toast("Saved " + saved.memberId);
  });
}
function archiveMember(m) {
  dialogConfirm("Archive member?", m.name, "Archive", async () => {
    await send("/members/" + m._id, {}, "DELETE");
    await members.load();
  });
}
function loadMembers() {
  const filters = options([
    field("q", "Name, member ID, phone or email", "search"),
    field("status", "Membership", [
      ["", "All"],
      ["active", "Active"],
      ["inactive", "Inactive or expired"],
    ]),
    field("sort", "Sort by", ["name", "memberId", "joinedDate", "expiry"]),
    field("order", "Order", [
      ["asc", "Ascending"],
      ["desc", "Descending"],
    ]),
  ]);
  members = paged("/members", filters, (data) =>
    table(
      ["Name", "Member ID", "Contact", "Joined", "Status", "Actions"],
      data.items.map((m) => [
        m.name,
        m.memberId,
        stack(m.email, m.phone),
        civil(m.joinedDate),
        pill(membership(m), membership(m) === "Active" ? "green" : "red"),
        row(
          button("Profile", () => showProfile(m._id), "small ghost"),
          button("Edit", () => editMember(m), "small ghost"),
          button("Archive", () => archiveMember(m), "small ghost")
        ),
      ]),
      "No matching members."
    )
  );
  if (params.has("new")) editMember();
  if (params.has("id")) showProfile(params.get("id")).catch(error => toast(error.message, true));
  return stack(
    horizontal(
      "Member directory",
      button("Add member", () => editMember(), "", "user-plus")
    ),
    card("", members.node)
  );
}
start(loadMembers);
