let circulation;
async function confirmIssue(input) {
  const preview = await send("/issues/preview", input);
  dialogConfirm(
    "Confirm issue",
    preview.bookTitle +
      " · " +
      preview.copyCode +
      " for " +
      preview.memberName +
      " (" +
      preview.memberId +
      "). Due " +
      shortDate(preview.dueDate) +
      " · " +
      cash(preview.policy.finePaise) +
      " per late day.",
    "Issue for " + preview.policy.days + " days",
    async () => {
      const saved = await send("/issues", { ...input, copyCode: preview.copyCode });
      await circulation.load();
      toast("Issued " + saved.copyCode + " · Due " + shortDate(saved.dueDate));
    }
  );
}
function confirmReturn(i) {
  ask(
    "Confirm return",
    [
      i.bookTitle +
        " · " +
        i.copyCode +
        " · " +
        i.memberName +
        " · Due " +
        shortDate(i.dueDate, i.policy?.timeZone) +
        " · " +
        i.daysLate +
        " late days · " +
        cash(i.balance) +
        " unpaid",
      field("disposition", "Copy status after return", ["Available", "Damaged", "Lost", "Maintenance"]),
    ],
    "Return copy",
    async (data) => {
      const saved = await send("/issues/" + i._id + "/return", data);
      await circulation.load();
      const receipt = stack(
        el("h2", "", settings.name),
        "Return " + saved._id,
        saved.bookTitle + " · " + saved.copyCode,
        saved.memberName,
        stamp(saved.returnDate),
        saved.disposition,
        "Balance " + cash(saved.balance)
      );
      const d = modal(
        "Book returned",
        receipt,
        row(
          button("Print / Save PDF", () => printPage("Return", receipt.cloneNode(true))),
          saved.balance
            ? button("Collect fine", () => {
                d.close();
                payment(
                  "Collect fine",
                  "/issues/" + saved._id + "/payment",
                  saved.balance,
                  circulation.load
                );
              })
            : null
        )
      );
    }
  );
}
function scanLoan(mode, camera) {
  let book, copy;
  scanner(
    mode === "return" ? "Return a copy" : "Scan book, then member",
    async (code) => {
      if (!book) {
        const legacy = code.startsWith("LIBMS:BOOK:");
        const key = legacy ? code.split(":")[2] : code;
        if (legacy) book = await apiRequest("/books/" + encode(key));
        else {
          const results = await apiRequest("/books?q=" + encode(key));
          const match = results.find((b) => b.isbn === key) || results[0];
          if (!match) throw Error("No matching title or barcode.");
          book = await apiRequest("/books/" + match._id);
        }
        copy = book.copies.find((c) => c.code === key);
        if (!copy && !legacy && book.isbn !== key) {
          book = null;
          throw Error("Use the full barcode or ISBN.");
        }
        if (mode === "return") {
          const loans = await apiRequest(
            "/issues?status=open&book=" + book._id + (copy ? "&copy=" + encode(copy.code) : "")
          );
          book = null;
          if (loans.length !== 1)
            throw Error(
              loans.length ? "Several copies are out. Scan the physical copy." : "No open loan found."
            );
          confirmReturn(loans[0]);
          return;
        }
        if (copy && !["Available", "Reserved"].includes(copy.status)) {
          book = null;
          throw Error("Copy is " + copy.status);
        }
        return book.title + " · " + (copy?.code || book.isbn) + " found. Scan the member card.";
      }
      let memberId;
      if (code.startsWith("LIBMS:MEMBER:")) memberId = code.split(":")[2];
      else
        memberId = (await apiRequest("/members?q=" + encode(code))).find(
          (m) => m.memberId === code
        )?._id;
      if (!memberId) throw Error("Scan the member QR code or enter the member ID.");
      await confirmIssue({ bookId: book._id, memberId, copyCode: copy?.code });
    },
    camera
  );
}
function manualIssue() {
  const book = field("searchBook", "Search title, ISBN or barcode", "search");
  const copies = field("copy", "Physical copy", [["", "Choose a copy"]], "", true);
  const picker = memberPicker();
  let version = 0;
  const results = stack();
  const search = async () => {
    const n = ++version;
    copies.lastChild.replaceChildren(new Option("Choose a copy", ""));
    await render(results, async () => {
      const books = await apiRequest("/books?limit=8&q=" + encode(book.lastChild.value));
      return row(
        ...books.map((b) =>
          button(
            b.title + " · " + b.isbn,
            async () => {
              const detail = await apiRequest("/books/" + b._id);
              if (n !== version) return;
              const list = detail.copies.filter((c) => ["Available", "Reserved"].includes(c.status));
              copies.lastChild.replaceChildren(
                ...list.map((c) => new Option(c.code + " · " + c.status, b._id + "/" + c.code))
              );
              if (!list.length) copies.lastChild.add(new Option("No available copies", ""));
            },
            "small ghost"
          )
        )
      );
    });
  };
  book.lastChild.oninput = debounce(search);
  search();
  ask("Issue book", [book, results, copies, picker], "Review issue", async (data) => {
    const [bookId, copyCode] = data.copy.split("/");
    await confirmIssue({ bookId, copyCode, memberId: data.member });
  });
}
function requests() {
  const box = stack();
  modal("Member requests", box);
  function load(page = 1) {
    return render(box, async () => {
      const data = await apiRequest("/requests?page=" + page);
      return stack(
        ...data.items.map((item) => {
          function decide(approve) {
            return dialogConfirm(
              approve ? "Approve request?" : "Decline request?",
              item.kind + " · " + item.title,
              "Confirm",
              async () => {
                await send("/requests/" + item._id, { approve });
                await load();
                await circulation.load();
              }
            );
          }
          return el(
            "div",
            "line",
            item.kind + " · " + item.title,
            link("Member", "members.html?id=" + item.member),
            row(
              button("Approve", () => decide(true)),
              button("Decline", () => decide(false))
            )
          );
        }),
        !data.items.length ? "No pending requests." : null,
        pagination(data, load)
      );
    });
  }
  load();
}
function loadIssuePage() {
  const filters = options([
    field("q", "Search member, title or barcode", "search", params.get("q") || ""),
    field(
      "status",
      "Loan status",
      [
        ["open", "Books out"],
        ["overdue", "Overdue"],
        ["returned", "Returned"],
      ],
      params.get("status")
    ),
  ]);
  circulation = paged("/issues", filters, (data) =>
    table(
      ["Book", "Copy", "Member", "Issued", "Due date", "Status", "Actions"],
      data.items.map((i) => [
        i.bookTitle,
        i.copyCode,
        i.memberName,
        shortDate(i.issueDate),
        shortDate(i.dueDate, i.policy?.timeZone),
        pill(i.status + (i.balance ? " · " + cash(i.balance) : ""), i.daysLate ? "red" : "green"),
        i.returnDate
          ? shortDate(i.returnDate)
          : row(
              button("Return", () => confirmReturn(i), "small"),
              button(
                "Renew",
                () =>
                  dialogConfirm("Renew loan?", i.bookTitle, "Renew", async () => {
                    await send("/issues/" + i._id + "/renew");
                    await circulation.load();
                  }),
                "small ghost"
              )
            ),
      ]),
      "No matching loans."
    )
  );
  if (params.has("scan")) scanLoan("issue", true);
  if (params.has("return")) scanLoan("return", false);
  if (params.has("new")) manualIssue();
  if (params.has("requests")) requests();
  return stack(
    card(
      "Circulation",
      el(
        "p",
        "muted",
        "New loans run for " +
          settings.days +
          " days. Fines start the following day at " +
          cash(settings.finePaise) +
          " per day."
      ),
      row(
        button("Issue book", manualIssue, "", "book-up"),
        button("Scan to issue", () => scanLoan("issue", true), "ghost", "scan-barcode"),
        button("Scan to return", () => scanLoan("return", true)),
        button("Member requests", requests)
      )
    ),
    card("Loans", circulation.node)
  );
}
start(loadIssuePage);
