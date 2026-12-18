require("dotenv").config({ path: require("node:path").join(__dirname, ".env") });
const express = require("express");
const cors = require("cors");
const { staff, admin, wrap } = require("./services/common");
const connectDB = require("./config/db");
const app = express();
const unavailable = { message: "Database or server configuration unavailable" };
app.disable("x-powered-by");
if (process.env.TRUST_PROXY_HOPS) app.set("trust proxy", Number(process.env.TRUST_PROXY_HOPS));
const origins = (
  process.env.FRONTEND_ORIGINS || "https://library-management-system-frontend-beta-bice.vercel.app"
)
  .split(",")
  .map((s) => s.trim());
if (!process.env.VERCEL && process.env.NODE_ENV !== "production") {
  origins.push("http://localhost:8080", "http://127.0.0.1:8080");
}
app.use((req, res, next) => {
  res.set({
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
  });
  if (req.headers.origin && !origins.includes(req.headers.origin))
    return res.status(403).json({ message: "Origin not allowed" });
  next();
});
const corsMiddleware = cors({ origin: origins, maxAge: 600 });
app.options("/api/*", corsMiddleware);
app.use(corsMiddleware, express.json({ limit: "256kb", strict: true }));
app.get("/", (req, res) => res.send("Library Management System API is running"));
app.use("/api", async (req, res, next) => {
  if (!(process.env.JWT_SECRET?.length >= 32)) {
    console.error("[API readiness] ConfigurationError: JWT_SECRET must be at least 32 characters");
    return res.status(503).json(unavailable);
  }

  try {
    await connectDB();
  } catch (error) {
    console.error(`[API readiness] ${connectDB.describeConnectionError(error)}`);
    return res.status(503).json(unavailable);
  }
  next();
});
app.use("/api/auth", require("./routes/authRoutes"));
app.use("/api/cron", require("./routes/cron"));
app.use("/api", require("./middleware/auth"));
app.use("/api/account", require("./routes/account"));
app.use("/api/requests", require("./routes/requests"));
app.use("/api/notifications", require("./routes/notifications"));
app.use(
  "/api",
  wrap((req, res, next) => {
    staff(req);
    next();
  })
);
for (const resource of ["book", "member", "issue", "seat"])
  app.use("/api/" + resource + "s", require("./routes/" + resource + "Routes"));
app.use("/api/reports", require("./routes/reports"));
app.use(
  "/api",
  wrap((req, res, next) => {
    admin(req);
    next();
  })
);
app.use("/api/admin", require("./routes/admin"));
app.use("/api/finance", require("./routes/finance"));
app.use((req, res) => res.status(404).json({ message: "Route not found" }));
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const invalid =
    ["CastError", "ValidationError", "StrictModeError"].includes(err.name) || err.status === 400;
  const duplicate = err.code === 11000;
  const status = duplicate ? 409 : invalid ? 400 : err.status || 500;
  res.status(status).json({
    message:
      err.publicMessage ||
      (duplicate
        ? (err.keyPattern?.username ? "Username already in use" : "Duplicate record. Check the identifier or refresh.")
        : invalid
          ? "Check the fields and try again."
          : status === 413
            ? "Request too large"
            : "Request failed. Please retry or contact the administrator."),
  });
});
if (require.main === module && !process.env.VERCEL)
  app.listen(process.env.PORT || 5000, () => console.log("Library API started"));
module.exports = app;
