const fs = require("node:fs");
const crypto = require("node:crypto");
fs.mkdirSync("private", { recursive: true, mode: 0o700 });
fs.writeFileSync(
  "private/cloud.env",
  [
    "BRDES_CLOUD_KEY=" + crypto.randomBytes(32).toString("hex"),
    "SUPABASE_DB_URL=",
    "BACKUP_KEY_FILE=",
    "",
  ].join("\n"),
  { flag: "wx", mode: 0o600 },
);
console.log(
  "Created local cloud configuration. Complete the two empty settings privately.",
);
