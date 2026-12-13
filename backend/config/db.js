// connect to mongodb
const mongoose = require("mongoose");

async function connectDB() {
  try {
    await mongoose.connect(process.env.MONGO_URI || "mongodb://127.0.0.1:27017/libraryDB");
    console.log("MongoDB connected");
  } catch (err) {
    console.log("MongoDB error:", err.message);
  }
}

module.exports = connectDB;
