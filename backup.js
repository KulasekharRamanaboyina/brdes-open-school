const fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto");
const { pipeline } = require("node:stream/promises");
const { DatabaseSync, backup } = require("node:sqlite");
const env = process.env;
const magic = Buffer.from("BRDES01");
const filename = /^school-\d{13}-[0-9a-f]{8}\.brdes$/;
function key(file, create) {
  if (create && !fs.existsSync(file))
    fs.writeFileSync(file, crypto.randomBytes(32), { mode: 0o600, flag: "wx" });
  const bytes = fs.readFileSync(file);
  if (bytes.length !== 32) throw Error("Invalid backup key");
  return bytes;
}
function validate(db) {
  if (
    db.prepare("PRAGMA integrity_check").get().integrity_check !== "ok" ||
    db.prepare("PRAGMA foreign_key_check").get()
  )
    throw Error("Invalid backup database");
}
function schedule(
  db,
  docKey,
  dir = env.BACKUP_DIR || "private/backups",
  keyFile = env.BACKUP_KEY_FILE || "private/backup.key",
) {
  let active = false,
    error = false;
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const list = () =>
    fs
      .readdirSync(dir)
      .filter((x) => filename.test(x))
      .sort()
      .reverse();
  const secret = key(keyFile, !list().length);
  function status() {
    const files = list();
    return {
      active,
      error,
      count: files.length,
      last: files.length ? Number(files[0].split("-")[1]) : null,
    };
  }
  async function create() {
    if (active) return;
    active = true;
    const name =
      "school-" +
      Date.now() +
      "-" +
      crypto.randomBytes(4).toString("hex") +
      ".brdes";
    const dest = path.join(dir, name),
      temp = dest + ".part";
    let work;
    try {
      work = fs.mkdtempSync(path.join(path.dirname(keyFile), "snapshot-"));
      const snapshot = path.join(work, "snapshot.db");
      await backup(db, snapshot);
      const copy = new DatabaseSync(snapshot, { readOnly: true });
      try {
        validate(copy);
      } finally {
        copy.close();
      }
      const iv = crypto.randomBytes(12),
        cipher = crypto.createCipheriv("aes-256-gcm", secret, iv);
      cipher.setAAD(magic);
      fs.writeFileSync(
        temp,
        Buffer.concat([magic, iv, cipher.update(docKey)]),
        { mode: 0o600, flag: "wx" },
      );
      await pipeline(
        fs.createReadStream(snapshot),
        cipher,
        fs.createWriteStream(temp, { flags: "a" }),
      );
      fs.appendFileSync(temp, cipher.getAuthTag(), { flush: true });
      fs.renameSync(temp, dest);
      for (const old of list().slice(14)) fs.unlinkSync(path.join(dir, old));
      error = false;
    } catch (e) {
      error = true;
      throw e;
    } finally {
      active = false;
      fs.rmSync(temp, { force: true });
      if (work) {
        fs.rmSync(path.join(work, "snapshot.db"), { force: true });
        fs.rmdirSync(work);
      }
    }
  }
  function daily() {
    if (!status().last || Date.now() - status().last >= 86400000)
      create().catch(() =>
        console.error(
          "Automatic backup failed. Check storage and permissions.",
        ),
      );
  }
  return {
    create,
    status,
    start() {
      daily();
      setInterval(daily, 3600000).unref();
    },
  };
}
async function restore(
  file,
  dest,
  keyFile = env.BACKUP_KEY_FILE || "private/backup.key",
  migrateQueue = false,
) {
  const secret = key(keyFile, false);
  const end = fs.statSync(file).size - 16;
  const fd = fs.openSync(file, "r"),
    head = Buffer.alloc(magic.length + 12 + 32),
    tag = Buffer.alloc(16);
  try {
    if (
      end <= head.length ||
      fs.readSync(fd, head, 0, head.length, 0) !== head.length ||
      !head.subarray(0, magic.length).equals(magic) ||
      fs.readSync(fd, tag, 0, 16, end) !== 16
    )
      throw Error("Invalid archive");
  } finally {
    fs.closeSync(fd);
  }
  const dec = crypto.createDecipheriv(
    "aes-256-gcm",
    secret,
    head.subarray(magic.length, magic.length + 12),
  );
  dec.setAAD(magic);
  dec.setAuthTag(tag);
  const docKey = dec.update(head.subarray(-32));
  fs.mkdirSync(dest, { mode: 0o700 });
  const snapshot = path.join(path.resolve(dest), "school.db");
  try {
    await pipeline(
      fs.createReadStream(file, { start: head.length, end: end - 1 }),
      dec,
      fs.createWriteStream(snapshot, { mode: 0o600, flags: "wx" }),
    );
    const db = new DatabaseSync(snapshot);
    try {
      validate(db);
      db.exec(
        "PRAGMA secure_delete=ON; DELETE FROM sessions; DELETE FROM resets; " +
          (migrateQueue
            ? ""
            : "UPDATE deliveries SET status='Skipped' WHERE status IN ('Queued','Sending');"),
      );
      const sources = ["documents", "issued"].map(
        (table) => "SELECT body,student,kind FROM " + table,
      );
      // Archives made before announcement attachments do not have this table.
      if (db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='announcement_files'").get())
        sources.push("SELECT body,announcement student,'announcement' kind FROM announcement_files");
      if (db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='payment_proofs'").get())
        sources.push("SELECT body,receipt student,'proof' kind FROM payment_proofs");
      for (const source of sources) {
        for (const row of db.prepare(source).iterate()) {
          const b = Buffer.from(row.body),
            c = crypto.createDecipheriv(
              "aes-256-gcm",
              docKey,
              b.subarray(0, 12),
            );
          c.setAAD(Buffer.from(row.student + ":" + row.kind));
          c.setAuthTag(b.subarray(-16));
          c.update(b.subarray(12, -16));
          c.final();
        }
      }
    } finally {
      db.close();
    }
    fs.writeFileSync(path.join(dest, "documents.key"), docKey, {
      mode: 0o600,
      flag: "wx",
    });
  } catch (e) {
    fs.rmSync(snapshot, { force: true });
    fs.rmdirSync(dest);
    throw e;
  }
}
module.exports = { schedule, restore };
if (require.main === module) {
  const [action, file, dest] = process.argv.slice(2);
  if (action !== "restore" || !file || !dest)
    throw Error("Usage: node backup.js restore archive.brdes NEW_DIRECTORY");
  restore(file, dest)
    .then(() => console.log("Restored and verified in", dest))
    .catch((e) => {
      console.error("Restore failed:", e.message);
      process.exitCode = 1;
    });
}
