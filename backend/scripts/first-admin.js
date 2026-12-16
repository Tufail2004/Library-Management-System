require("dotenv").config();
const mongoose = require("mongoose");
const User = require("../models/User");
const { account } = require("../services/accounts");
async function main() {
  if (!process.env.MONGO_URI || !process.env.FIRST_ADMIN_PASSWORD || !process.env.FIRST_ADMIN_USERNAME)
    throw Error();
  await mongoose.connect(process.env.MONGO_URI);
  if (await User.exists({ role: "admin" }))
    return console.log("An administrator already exists. No changes made.");
  await account(
    { username: process.env.FIRST_ADMIN_USERNAME, password: process.env.FIRST_ADMIN_PASSWORD },
    "admin"
  );
  console.log("Administrator created.");
}
main()
  .catch(() => {
    console.error("Check setup variables, password requirements and database access.");
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
