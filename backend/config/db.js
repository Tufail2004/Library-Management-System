const mongoose = require("mongoose");

let connectPromise;

async function connectDB() {
  if (mongoose.connection.readyState === 1) return;
  if (connectPromise) return connectPromise;

  const uri = process.env.MONGO_URI;
  if (!uri) throw Object.assign(new Error("MONGO_URI is missing"), { code: "MONGO_URI_MISSING" });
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

function describeConnectionError(error) {
  if (error?.code === "MONGO_URI_MISSING")
    return "ConfigurationError: MONGO_URI is missing";
  if (error?.code === 18 || /Authentication failed/i.test(error?.message))
    return "MongoServerError: MongoDB authentication failed";

  // Driver errors can include connection details. Only return fixed messages.
  switch (error?.name) {
    case "MongoParseError":
      return "MongoParseError: MongoDB connection string is invalid";
    case "MongoServerSelectionError":
    case "MongooseServerSelectionError":
      if (/ECONNREFUSED/.test(error.message))
        return `${error.name}: MongoDB connection refused`;
      if (/ENOTFOUND|EAI_AGAIN/.test(error.message))
        return `${error.name}: MongoDB hostname lookup failed`;
      if (error.reason?.type === "ReplicaSetNoPrimary")
        return `${error.name}: No MongoDB replica set primary available`;
      return `${error.name}: No reachable MongoDB server selected`;
    default:
      return "MongoDB connection error: Could not connect to MongoDB";
  }
}

module.exports = connectDB;
module.exports.describeConnectionError = describeConnectionError;
