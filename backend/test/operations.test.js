const test = require("node:test");
const assert = require("node:assert/strict");
const isolated = require("./isolated");
const { day, iso, addDays } = require("../services/dates");
const Booking = require("../models/SeatBooking");
const Transaction = require("../models/Transaction");
const { loanView } = require("../services/loans");

test("settings, payments, refunds, reservations and migration", () =>
  isolated(async ({ url, password, migrate }) => {
    let token;
    async function api(path, data, method = data ? "POST" : "GET", status = 200) {
      const response = await fetch(url + path, {
        method,
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const body = await response.json();
      assert.equal(response.status, status, path + " " + (body.message || ""));
      return body;
    }
    const login = async (username) => (await api("/auth/login", { username, password, role: "admin" })).token;
    const owner = (token = await login("owner"));
    const { settings } = await api("/account");
    settings.capacity = 20;
    settings.seats = [{ no: 2, label: "Lab", status: "Maintenance" }];
    settings.finePaise = 1234;
    settings.maxBooks = 1;
    await api("/admin/settings", settings, "PUT");
    assert.equal((await api("/seats/map")).freeNow, 19);
    const { Settings } = require("../models/Operations");
    const duplicate = { no: 2, label: "Duplicate legacy entry" };
    await Settings.updateOne({ _id: "library" }, { $push: { seats: duplicate } });
    const seat = (await api("/seats/map")).chairs.find(({ chairNo }) => chairNo === 2);
    assert.equal(seat.label, "Lab");
    assert.equal(seat.status, "Maintenance");
    await api("/admin/settings", settings, "PUT");
    await api("/admin/settings", { ...settings, days: -1 }, "PUT", 400);
    const member = await api("/members", { name: "Reader", email: "reader@example.org" });
    const other = await api("/members", { name: "Second" });
    const book = await api("/books", { title: "A", author: "Book", isbn: "a", totalCopies: 2 });
    const second = await api("/books", { title: "B", author: "Book", isbn: "b" });
    assert.equal((await api("/books?limit=1&page=2")).items[0].title, "B");
    const copyPath = "/books/" + book._id + "/copies/" + book.copies[1].code;
    await api(copyPath, { status: "Lost" }, "PUT");
    assert.equal((await api("/books/" + book._id)).availableCopies, 1);
    assert.equal((await api("/reports?kind=damage")).total, 1);
    await api(copyPath, { status: "Available" }, "PUT");
    const loan = await api("/issues", { memberId: member._id, bookId: book._id });
    assert.equal(loan.policy.finePaise, 1234);
    await api("/issues", { memberId: member._id, bookId: second._id }, "POST", 409);
    await api("/issues/" + loan._id + "/renew", {});
    const updated = (await api("/issues?status=active"))[0];
    assert.equal(day(updated.dueDate), iso(addDays(day(loan.dueDate), 24)));
    assert.equal(loanView(updated, addDays(updated.dueDate, 2)).balance, 2468);
    const input = {
      member: member._id,
      planType: "trial",
      startTime: "08:00",
      chairNo: 1,
      lockerNo: "3",
      discount: "10.01",
      amountPaid: "130.02",
      paymentMethod: "cash",
    };
    const booking = await api("/seats/bookings", input);
    await api("/seats/bookings", { ...input, chairNo: 3, member: other._id }, "POST", 409);
    const path = "/seats/bookings/" + booking._id;
    assert.equal(booking.chargePaise, 13999);
    assert.equal((await api(path + "/pause", { days: 2 })).status, "paused");
    await api(path + "/resume", {});
    await api(path, { chairNo: 3 }, "PUT");
    const payment = await api(path + "/payment", { amount: "9.97", paymentMethod: "card" });
    assert.equal(payment.paymentStatus, "paid");
    await api(path + "/payment", { amount: 1, paymentMethod: "cash" }, "POST", 409);
    await api("/finance/" + payment.receipt._id + "/refund", { amount: "0.99", method: "cash" });
    const totals = (await api("/finance")).summary;
    assert.equal(totals.income, 13900);
    assert.equal(totals.locker, 9901);
    assert.equal(totals.pending, 99);
    await api(path + "/cancel", {});
    assert.equal((await api("/finance")).summary.pending, 0);
    assert.equal((await api("/finance")).summary.income, 13900);
    const legacy = await Booking.create({
      member: other._id,
      memberId: other.memberId,
      memberName: other.name,
      chairNo: 5,
      planType: "trial",
      planHours: 4,
      price: 50,
      startDate: new Date(),
      endDate: new Date(),
      startTime: "06:00",
      endTime: "10:00",
      payments: [{ amount: 10 }, { amount: 25 }],
      amountPaid: 35,
    });
    await migrate(true);
    await migrate(true);
    assert.equal(await Transaction.countDocuments({ booking: legacy._id }), 2);
    assert.equal((await api("/finance")).summary.income, 17400);
    const split = await api("/reports?kind=transactions&category=Locker+fees");
    assert.equal(split.income, 9901);
    const Issue = require("../models/Issue");
    const historical = await Issue.create({
      book: book._id,
      member: member._id,
      memberId: member.memberId,
      memberName: member.name,
      bookTitle: book.title,
      status: "returned",
      fine: 10,
      returnDate: new Date(),
    });
    assert.equal((await api("/reports?kind=fines&state=Review")).total, 1);
    assert.equal((await api("/finance")).summary.pending, 1500);
    await api("/issues/" + historical._id + "/reconcile", {
      date: day(),
      status: "paid",
      method: "cash",
    });
    await api(
      "/issues/" + historical._id + "/reconcile",
      { date: day(), status: "paid", method: "cash" },
      "POST",
      409
    );
    assert.equal((await api("/finance")).summary.income, 18400);
  }));
