const mongoose = require("mongoose");
const express = require("express");
const crypto = require("node:crypto");
mongoose.set("transactionAsyncLocalStorage", true);

function check(condition, message = "Invalid input", status = 400) {
  if (!condition) throw Object.assign(new Error(message), { status, publicMessage: message });
}
function found(value, message = "Record not found") {
  check(value, message, 404);
  return value;
}
function str(value, max = 150, required = false) {
  check(value == null || typeof value === "string", "Expected text");
  const text = (value || "").trim();
  check(text.length <= max && (!required || text), "Check required fields and text length");
  return text;
}
function integer(n, min, max) {
  check(typeof n === "number" || (typeof n === "string" && /^\d+$/.test(n)), "Expected a whole number");
  const value = Number(n);
  check(
    Number.isSafeInteger(value) && value >= min && value <= max,
    "Enter a whole number from " + min + " to " + max
  );
  return value;
}
function paise(n) {
  check(
    (typeof n === "number" || typeof n === "string") && /^\d{1,9}(\.\d{1,2})?$/.test(String(n)),
    "Enter a positive amount with at most two decimals"
  );
  return Math.round(Number(n) * 100);
}
function search(q, fields) {
  const value = str(q, 100);
  if (!value) return {};
  const pattern = new RegExp(value.replace(/[.*+?^$()|[\]\\]/g, "\\$&"), "i");
  return { $or: fields.map((field) => ({ [field]: pattern })) };
}
function paging(query) {
  const limit = integer(query.limit || 25, 1, 100);
  const page = integer(query.page || 1, 1, 1000000);
  return { page, limit, skip: (page - 1) * limit };
}
async function list(model, filter, query, fields, projection = "") {
  const { page, limit, skip } = paging(query);
  const sort = fields.includes(query.sort) ? query.sort : fields[0];
  const order = query.order === "desc" ? -1 : 1;
  const rows = model
    .find(filter, projection)
    .sort({ [sort]: order, _id: order })
    .skip(skip)
    .limit(limit)
    .lean();
  if (!query.page) return rows;
  const [items, total] = await Promise.all([rows, model.countDocuments(filter)]);
  return { items, page, limit, total };
}
function admin(req) {
  check(req.user.role === "admin", "Administrator access required", 403);
}
function staff(req) {
  check(["admin", "librarian"].includes(req.user.role), "Staff access required", 403);
}
function wrap(fn) {
  return (req, res, next) =>
    Promise.resolve()
      .then(() => fn(req, res, next))
      .catch(next);
}
function router() {
  const r = express.Router();
  for (const method of ["get", "post", "put", "delete", "patch"]) {
    const route = r[method].bind(r);
    r[method] = (path, fn) =>
      route(
        path,
        wrap(async (req, res) => {
          const data = await fn(req);
          res.json(data ?? { ok: true });
        })
      );
  }
  return r;
}
function transaction(work) {
  return mongoose.connection.transaction(work, { readPreference: "primary" });
}
function digest(text) {
  return crypto.createHash("sha256").update(text).digest("hex");
}
module.exports = {
  check,
  found,
  str,
  integer,
  paise,
  search,
  paging,
  list,
  admin,
  staff,
  wrap,
  router,
  transaction,
  digest,
};
