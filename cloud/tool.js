const { open, connect } = require("./store");
const { DatabaseSync } = require("node:sqlite");
const fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const backup = require("../backup");
async function main() {
  const [action, arg, output] = process.argv.slice(2);
  if (!["import", "list", "export"].includes(action))
    throw Error("Specify import, list or export.");
  const pool = connect();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "brdes-transfer-"));
  try {
    const store = await open(pool, process.env.BRDES_CLOUD_KEY);
    if (action === "list") {
      const list = await pool.query(
        "SELECT stamp FROM brdes_cloud.images ORDER BY stamp DESC",
      );
      for (const row of list.rows)
        console.log(
          Number(row.stamp)
            ? row.stamp + " " + new Date(Number(row.stamp)).toISOString()
            : "Current version",
        );
      return;
    }
    const dest = path.join(dir, "verified"),
      file = path.join(dest, "school.db"),
      key = path.join(dest, "documents.key");
    if (action === "import") {
      if (!arg || !process.env.BACKUP_KEY_FILE)
        throw Error("Supply the archive path and BACKUP_KEY_FILE.");
      await backup.restore(
        arg,
        dest,
        process.env.BACKUP_KEY_FILE,
        process.argv.includes("--move-queue"),
      );
      const db = new DatabaseSync(file, { readOnly: true });
      try {
        if (
          !db
            .prepare(
              "SELECT id FROM users WHERE role='admin' AND password IS NOT NULL",
            )
            .get()
        )
          throw Error("No admin account");
      } finally {
        db.close();
      }
      await store.save(file, fs.readFileSync(key), true);
      console.log(
        "Imported verified school into empty cloud store. Sign in again.",
      );
    } else {
      if (
        !output ||
        !/^\d+$/.test(arg) ||
        !process.env.BACKUP_KEY_FILE ||
        !fs.existsSync(process.env.BACKUP_KEY_FILE)
      )
        throw Error(
          "Supply timestamp (0 for current), new output directory and an existing BACKUP_KEY_FILE.",
        );
      fs.mkdirSync(dest);
      await store.load(dest, Number(arg));
      fs.mkdirSync(output, { mode: 0o700 });
      const db = new DatabaseSync(file, { readOnly: true });
      try {
        await backup
          .schedule(
            db,
            fs.readFileSync(key),
            output,
            process.env.BACKUP_KEY_FILE,
          )
          .create();
      } finally {
        db.close();
      }
      console.log("Encrypted export saved.");
    }
  } finally {
    await pool.end();
    for (const name of ["school.db", "documents.key"])
      fs.rmSync(path.join(dir, "verified", name), { force: true });
    if (fs.existsSync(path.join(dir, "verified")))
      fs.rmdirSync(path.join(dir, "verified"));
    fs.rmdirSync(dir);
  }
}
main().catch((e) => {
  console.error(
    "Transfer failed. Verify the source, destination, key and database access.",
    e.code || "",
  );
  process.exitCode = 1;
});
