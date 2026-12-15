const express = require("express");
const cors = require("cors");
require("dotenv").config();
const connectDB = require("./config/db");

const app = express();
const defaultFrontendOrigin = "https://library-management-system-frontend-beta-bice.vercel.app";
const allowedOrigins = (process.env.FRONTEND_ORIGINS || defaultFrontendOrigin)
  .split(",")
  .map(function (origin) { return origin.trim(); })
  .filter(Boolean);

app.use(cors({
  origin: function (origin, callback) {
    if (!origin || allowedOrigins.indexOf(origin) !== -1 || /^https?:\/\/localhost(:\d+)?$/.test(origin)) {
      return callback(null, true);
    }
    return callback(new Error("Origin is not allowed by CORS"));
  }
}));
app.use(express.json());

app.use(async function (req, res, next) {
  try {
    await connectDB();
    next();
  } catch (err) {
    console.error("MongoDB connection error:", err.message);
    res.status(503).json({ message: "Database is not available" });
  }
});

app.get("/", (req, res) => {
  res.send("Library Management System API is running");
});

app.use("/api/auth", require("./routes/authRoutes"));
app.use("/api/books", require("./routes/bookRoutes"));
app.use("/api/members", require("./routes/memberRoutes"));
app.use("/api/issues", require("./routes/issueRoutes"));
app.use("/api/seats", require("./routes/seatRoutes"));

const PORT = process.env.PORT || 5000;

if (!process.env.VERCEL) {
  app.listen(PORT, () => console.log("Server running on port " + PORT));
}

module.exports = app;
