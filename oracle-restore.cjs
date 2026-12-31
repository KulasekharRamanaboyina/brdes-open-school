// Run inside a one-off Compose container. The source backup and its key
// are mounted read-only during migration, never added to the image.
const { restore } = require("./backup");
const { DatabaseSync } = require("node:sqlite");
const fs = require("node:fs");

async function migrate(root, transfer) {
  process.umask(0o077);
  const target = root + "/current";
  const staging = root + "/incoming";
  if (fs.existsSync(target))
    throw Error("Target already exists. Restore cancelled.");
  await restore(transfer + "/school.brdes", staging, transfer + "/backup.key");
  const db = new DatabaseSync(staging + "/school.db", { readOnly: true });
  try {
    if (
      !db
        .prepare(
          "SELECT 1 FROM users WHERE role='admin' AND password IS NOT NULL",
        )
        .get()
    )
      throw Error("No administrator found. Do not start the portal.");
  } finally {
    db.close();
  }
  fs.renameSync(staging, target);
  console.log(
    "Database and encrypted files verified. Users must sign in again.",
  );
}
module.exports = migrate;
if (require.main === module)
  migrate("/app/private", "/transfer").catch((err) => {
    console.error("Migration stopped:", err.message);
    process.exitCode = 1;
  });
