const mongoose = require("mongoose");

let connectPromise;

async function connectDB() {
  if (mongoose.connection.readyState === 1) return;
  if (connectPromise) return connectPromise;

  const uri = process.env.MONGO_URI;
  if (!uri) throw new Error("Missing configuration");
  connectPromise = mongoose
    .connect(uri, {
      serverSelectionTimeoutMS: 5000,
      maxPoolSize: 10,
      autoIndex: false,
      autoCreate: false,
    })
    .finally(() => {
      connectPromise = null;
    });

  return connectPromise;
}

module.exports = connectDB;
