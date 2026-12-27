// A single process owns the disposable SQLite copy. Serialize mutations and
// never acknowledge a write until the new revision commits in PostgreSQL.
const fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os");
async function start(
  store,
  env = process.env,
  onFailure = () => setTimeout(() => process.exit(1), 500).unref(),
) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "brdes-"));
  const file = path.join(dir, "school.db");
  env.DB = file;
  env.DOCUMENT_KEY_FILE = path.join(dir, "documents.key");
  const clean = () => {
    for (const f of [
      "school.db",
      "documents.key",
      "school.db-journal",
      "school.db-wal",
      "school.db-shm",
    ])
      fs.rmSync(path.join(dir, f), { force: true });
    fs.rmdirSync(dir);
  };
  try {
    await store.load(dir);
  } catch (e) {
    clean();
    throw e;
  }
  const key = fs.readFileSync(env.DOCUMENT_KEY_FILE);
  let db,
    changes = -1,
    failed = false,
    tail = Promise.resolve(),
    active = false;
  const unavailable = () =>
    Object.assign(
      Error(
        "Storage unavailable. Reconnect and check the record before retrying.",
      ),
      { unavailable: true },
    );
  async function protect(work) {
    if (failed) throw unavailable();
    try {
      return await work();
    } catch {
      if (!failed) {
        failed = true;
        console.error(
          "Cloud copy could not be verified. Restarting from the committed version.",
        );
        onFailure();
      }
      throw unavailable();
    }
  }
  async function commit(snapshot = false) {
    return protect(async () => {
      const next = db.prepare("SELECT total_changes() n").get().n;
      if (!snapshot && changes === next) return;
      if (db.isTransaction) throw Error("Open transaction");
      await store.save(file, key, snapshot);
      changes = next;
    });
  }
  function serial(work) {
    const result = tail.then(async () => {
      await protect(() => store.assertCurrent());
      try {
        return await work();
      } finally {
        await commit();
      }
    });
    tail = result.catch(() => {});
    return result;
  }
  const backups = {
    status: () => ({ ...store.status(), active, error: failed }),
    create: async () => {
      active = true;
      try {
        await commit(true);
      } finally {
        active = false;
      }
    },
  };
  async function daily() {
    if (!store.status().last || Date.now() - store.status().last >= 86400000)
      await backups.create();
  }
  function route(fn) {
    return async (q, r) => {
      let pending,
        hasBody = false;
      const json = r.json;
      if (q.method === "POST")
        r.json = (data) => {
          pending = data;
          hasBody = true;
          return r;
        };
      try {
        await serial(() => fn(q, r));
      } catch (e) {
        if (e.unavailable) r.removeHeader("Set-Cookie");
        throw e;
      } finally {
        r.json = json;
      }
      if (hasBody) r.json(pending);
    };
  }
  async function bind(connection) {
    db = connection;
    db.exec("PRAGMA journal_mode=DELETE;");
    await commit();
  }
  return {
    serial,
    commit,
    route,
    backups,
    daily,
    bind,
    healthy: () => !failed,
    clean,
  };
}
module.exports = { start };
