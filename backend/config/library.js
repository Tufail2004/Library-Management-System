const mongoose = require("mongoose");
const { AsyncLocalStorage } = require("node:async_hooks");
const context = new AsyncLocalStorage();
let initialized;

// Both libraries use identical collection names so aggregation joins stay local.
async function inDemo(work) {
  const primary = mongoose.connection;
  const db = primary.useDb(primary.name + "_portfolio_demo", { useCache: true });
  if (!initialized || initialized.db !== db) {
    const models = Object.values(primary.models).map(({ modelName, schema }) =>
      db.models[modelName] || db.model(modelName, schema)
    );
    initialized = { db, ready: Promise.all(models.map(model => model.createIndexes())).catch(error => {
      initialized = undefined;
      throw error;
    }) };
  }
  await initialized.ready;
  return context.run(db, work);
}

function libraryModel(name, schema) {
  const primary = mongoose.model(name, schema);
  function current() {
    const db = context.getStore();
    return db ? db.model(name) : primary;
  }
  return new Proxy(primary, {
    get(_, key) {
      const model = current();
      const value = model[key];
      return typeof value === "function" ? value.bind(model) : value;
    },
    construct(_, args) {
      return new (current())(...args);
    },
  });
}
module.exports = { libraryModel, inDemo };
