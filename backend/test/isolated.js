const { spawn } = require("node:child_process");
const { mkdtempDisposableSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { randomBytes } = require("node:crypto");
const mongoose = require("mongoose");
const { setTimeout: delay } = require("node:timers/promises");
const assert = require("node:assert/strict");
async function isolated(run) {
  const temp = mkdtempDisposableSync(join(tmpdir(), "lms-test-"));
  const dir = temp.path;
  const port = 30000 + Math.floor(Math.random() * 20000);
  const name = "lms" + randomBytes(6).toString("hex");
  const host = "127.0.0.1:" + port;
  const mongo = spawn("mongod", [
    "--port",
    String(port),
    "--bind_ip",
    "127.0.0.1",
    "--dbpath",
    dir,
    "--replSet",
    name,
    "--logpath",
    dir + "/log",
    "--oplogSize",
    "64",
    "--wiredTigerCacheSizeGB",
    "0.25",
  ]);
  let server;
  const stopped = new Promise((resolve) => mongo.once("close", resolve));
  let startupError;
  mongo.on("error", (e) => {
    startupError = e;
  });
  try {
    await delay(800);
    if (startupError) throw Error("Install mongod and make it available on PATH.");
    assert.equal(mongo.exitCode, null, "temporary MongoDB failed");
    const uri = "mongodb://" + host + "/" + name;
    const client = await mongoose.mongo.MongoClient.connect(uri + "?directConnection=true", {
      serverSelectionTimeoutMS: 5000,
    });
    try {
      await client.db("admin").command({ replSetInitiate: { _id: name, members: [{ _id: 0, host }] } });
    } finally {
      await client.close();
    }
    process.env.NODE_ENV = "test";
    process.env.EXTERNAL_REMINDERS = "disabled";
    process.env.MONGO_URI = uri + "?replicaSet=" + name;
    process.env.JWT_SECRET = randomBytes(48).toString("hex");
    process.env.FRONTEND_ORIGINS = "http://localhost:8080,http://127.0.0.1:8080";
    const app = require("../server");
    await require("../config/db")();
    const migrate = require("../scripts/migrate");
    await migrate(true);
    server = app.listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    const url = "http://127.0.0.1:" + server.address().port + "/api";
    const password = randomBytes(15).toString("hex");
    const User = require("../models/User");
    await User.collection.insertOne({
      username: "owner",
      role: "admin",
      password: await require("bcryptjs").hash(password, 10),
    });
    await run({ url, password, migrate });
  } finally {
    server?.close();
    await mongoose.disconnect();
    mongo.kill("SIGTERM");
    await stopped;
    temp.remove();
  }
}
module.exports = isolated;
