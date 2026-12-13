const mongoose = require("mongoose");

let connectPromise;

async function connectDB() {
  if (mongoose.connection.readyState === 1) return;
  if (connectPromise) return connectPromise;

  const uri = process.env.MONGO_URI || "mongodb://127.0.0.1:27017/libraryDB";
  connectPromise = mongoose.connect(uri).then(function () {
    console.log("MongoDB connected");
  }).catch(function (err) {
    connectPromise = null;
    throw err;
  });

  return connectPromise;
}

module.exports = connectDB;
