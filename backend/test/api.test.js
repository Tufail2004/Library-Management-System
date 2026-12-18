const test = require("node:test");
const assert = require("node:assert/strict");
const isolated = require("./isolated");
test("isolated MongoDB workflows", () =>
  isolated(async ({ url, password, migrate }) => {
    let token;
    async function request(path, data, method, expected = 200) {
      const response = await fetch(url + path, {
        method: method || (data ? "POST" : "GET"),
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify(data),
      });
      const result = await response.json();
      if (expected)
        assert.equal(
          response.status,
          expected,
          path + " " + response.status + " " + (result.message || "")
        );
      return expected ? result : response.status;
    }
    const login = (username, role = "admin") => request("/auth/login", { username, role, password });
    token = (await login("owner")).token;
    const owner = token;
    await request("/admin/users", { username: "staff", password, role: "librarian" });
    token = (await login("staff", "librarian")).token;
    await request("/admin/users", undefined, "GET", 403);
    await request("/finance", undefined, "GET", 403);
    const a = await request("/members", { name: "One" });
    const b = await request("/members", { name: "Two" });
    const book = await request("/books", { title: "Test", author: "A", isbn: "111", totalCopies: 3 });
    assert.equal(new Set(book.copies.map((c) => c.code)).size, 3);
    await request("/books/" + book._id, { title: "Updated" }, "PUT");
    assert.equal((await request("/books?q=updated&page=1")).total, 1);
    const issue = {
      bookId: book._id,
      copyCode: book.copies[0].code,
      memberId: a._id,
      dueDate: "2000-01-01",
    };
    assert.equal((await request("/issues/preview", issue)).policy.days, 24);
    const race = (path, rows) =>
      Promise.all(rows.map((row) => request(path, row, "POST", 0))).then((results) =>
        assert.deepEqual(results.sort(), [200, 409], path + " " + results)
      );
    await race("/issues", [issue, { ...issue, memberId: b._id }]);
    const loan = (await request("/issues?status=open"))[0];
    assert.equal((await request("/books/stock")).books[0].copiesOut, 1);
    const dates = require("../services/dates");
    assert.equal(dates.day(loan.dueDate), dates.iso(dates.addDays(dates.day(), 24)));
    const Issue = require("../models/Issue");
    await Issue.updateOne({ _id: loan._id }, { dueDate: dates.addDays(new Date(), -2) });
    assert.equal((await request("/issues/overdue"))[0].fine, 20);
    await race("/issues/" + loan._id + "/return", [{}, {}]);
    assert.equal((await request("/books/" + book._id)).availableCopies, 3);
    assert.equal((await request("/issues/fines")).pending, 20);
    await request("/issues/" + loan._id + "/payment", { amount: 5, method: "UPI" });
    await request("/issues/" + loan._id + "/waive", { amount: 1, reason: "test" }, "POST", 403);
    const seat = {
      planType: "4hour",
      chairNo: 1,
      startTime: "06:00",
      amountPaid: "100.55",
      paymentMethod: "cash",
    };
    await race("/seats/bookings", [
      { ...seat, member: a._id },
      { ...seat, member: b._id },
    ]);
    const admission = (await request("/seats/bookings"))[0];
    await request("/seats/bookings", {
      ...seat,
      member: admission.member === a._id ? b._id : a._id,
      startTime: "10:00",
    });
    const renewal = await request("/seats/bookings/" + admission._id + "/renew", {});
    assert.equal(renewal.paidPaise, 10055);
    assert.equal(renewal.chargePaise, 100000);
    const scan = { code: admission.memberId };
    await race("/seats/entries/start", [scan, scan]);
    await request("/seats/entries/start", { ...scan, mode: "exit" });
    assert.equal((await request("/seats/sitting")).length, 0);
    token = owner;
    await request("/finance", {
      title: "Power",
      type: "Expense",
      category: "Electricity",
      amount: "11.10",
      date: dates.day(),
      method: "bank",
    });
    const f = (await request("/finance")).summary;
    assert.equal(f.income, 20610);
    assert.equal(f.profit, 19500);
    await request("/reports/dashboard");
    const charts = await request("/reports/charts");
    assert.equal(charts.monthly[0].income, 20610);
    assert.equal(charts.seats.length, 1);
    const notices = await request("/notifications?count=1");
    assert.ok(notices.unread > 0);
    await request("/account/preferences", { muted: [] }, "PUT");
    assert.equal((await request("/notifications?count=1")).unread, notices.unread);
    await request("/notifications/read", { id: "all" });
    assert.equal((await request("/notifications?count=1")).unread, 0);
    await request("/cron", undefined, "GET", 401);
    await request("/issues/" + loan._id + "/waive", { amount: 1, reason: " " }, "POST", 400);
    await request("/issues/" + loan._id + "/waive", { amount: 15, reason: "Approved exception" });
    assert.equal((await request("/issues/fines")).pending, 0);
    const again = await request("/issues", issue);
    await request("/issues/" + again._id + "/return", { disposition: "Damaged" });
    assert.equal((await request("/books/" + book._id)).availableCopies, 2);
    const method = await request("/reports?kind=transactions&method=UPI");
    assert.equal(method.income, 500);
    assert.equal(method.total, 1);
    for (const role of ["admin", "librarian"]) {
      const username = "demo_" + role;
      const credentials = { username, password: password.slice(0, 5), role };
      const tooShort = await request("/auth/register", { ...credentials, password: password.slice(0, 4) }, "POST", 400);
      assert.match(tooShort.message, /at least 5 characters/);
      await request("/auth/register", { ...credentials, password: "é".repeat(37) }, "POST", 400);
      await request("/auth/register", credentials);
      await request("/auth/register", credentials, "POST", 409);
      await request("/auth/login", { ...credentials, role: role === "admin" ? "librarian" : "admin" }, "POST", 401);
      token = (await request("/auth/login", credentials)).token;
      assert.equal((await request("/account")).role, role);
      await request("/reports/dashboard");
      await request("/members/" + a._id, undefined, "GET", 404);
      assert.equal((await request("/books")).length, 0);
      if (role === "admin") {
        assert.deepEqual((await request("/admin/users")).map(user => user.username), [username]);
        await request("/members", { name: "Demo member" });
      }
      await request("/finance", undefined, "GET", role === "admin" ? 200 : 403);
    }
    await request("/account/logout", {});
    await request("/account", undefined, "GET", 401);
    token = owner;
    assert.equal((await request("/members?q=Demo&page=1")).total, 0);
    const Book = require("../models/Book");
    const legacy = await Book.create({
      title: "Legacy",
      isbn: "222",
      author: "test",
      totalCopies: 2,
      availableCopies: 1,
    });
    const old = await Issue.create({
      member: a._id,
      memberId: a.memberId,
      memberName: a.name,
      book: legacy._id,
      bookTitle: legacy.title,
      dueDate: new Date(),
    });
    assert.equal((await migrate()).titles, 1);
    assert.equal((await Book.findById(legacy.id)).copies.length, 0);
    await migrate(true);
    assert.equal((await migrate(true)).titles, 0);
    const migrated = await Issue.findById(old.id);
    assert.equal(+migrated.dueDate, +old.dueDate);
    assert.ok(migrated.copyCode);
  }));
