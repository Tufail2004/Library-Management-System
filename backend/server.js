const express = require("express");
const cors = require("cors");
require("dotenv").config();
const connectDB = require("./config/db");

const app = express();
app.use(cors());
app.use(express.json());

connectDB();

app.get("/", (req, res) => {
  res.send("Library Management System API is running");
});

app.use("/api/auth", require("./routes/authRoutes"));
app.use("/api/books", require("./routes/bookRoutes"));
app.use("/api/members", require("./routes/memberRoutes"));
app.use("/api/issues", require("./routes/issueRoutes"));
app.use("/api/seats", require("./routes/seatRoutes"));

const PORT = process.env.PORT || 5000;

// on Vercel we do not listen, Render needs it
if (!process.env.VERCEL) {
  app.listen(PORT, () => console.log("Server running on port " + PORT));
}

module.exports = app;
