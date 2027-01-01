// Run a temporary, isolated HTTPS preview. No local student data or provider settings.
const fs = require("node:fs");
const crypto = require("node:crypto");
const { spawn } = require("node:child_process");
const path = require("node:path");
process.chdir(__dirname);
const binary = path.resolve("sdk/cloudflared.exe");
const sha = "6957105acaf646bd45a85f651057bde93738a7124dc41d6324f8abfe530a7264";
const dir = "private/preview";
fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
if (
  !fs.existsSync(binary) ||
  crypto.createHash("sha256").update(fs.readFileSync(binary)).digest("hex") !==
    sha
) {
  throw Error(
    "Install the verified cloudflared build using Start Public Preview.cmd",
  );
}
let server, site;
const port = "37941";
const tunnel = spawn(
  binary,
  [
    "tunnel",
    "--no-autoupdate",
    "--protocol",
    "http2",
    "--url",
    "http://127.0.0.1:" + port,
  ],
  { windowsHide: true },
);
function stop() {
  if (server && !server.killed) server.kill();
  if (!tunnel.killed) tunnel.kill();
}
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, stop);
tunnel.on("exit", (code) => {
  process.exitCode = code || 0;
  stop();
});
function line(data) {
  const msg = data.toString();
  const url = msg.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com\b/)?.[0];
  if (/ERR|failed/i.test(msg)) console.error(msg.trim().slice(0, 400));
  if (!url || site) return;
  site = url;
  server = spawn(process.execPath, ["server.js"], {
    stdio: "inherit",
    windowsHide: true,
    env: {
      SystemRoot: process.env.SystemRoot,
      TEMP: process.env.TEMP,
      TMP: process.env.TMP,
      PORT: port,
      HOST: "127.0.0.1",
      NODE_ENV: "production",
      PUBLIC_URL: site,
      ADMIN_PHONE: process.env.PREVIEW_ADMIN_PHONE || "9000000000",
      BOOT: dir + "/admin.txt",
      DB: dir + "/school.db",
      DOCUMENT_KEY_FILE: dir + "/documents.key",
      BACKUP_KEY_FILE: dir + "/backup.key",
      BACKUP_DIR: dir + "/backups",
      NOTIFICATIONS_LIVE: "no",
    },
  });
  console.log("Temporary public preview:", site);
  fs.writeFileSync(dir + "/url.txt", site + "\n");
  console.log(
    "Initial credentials in private/preview/admin.txt. Use test records only. Press Ctrl+C to stop.",
  );
  server.on("exit", stop);
}
tunnel.stdout.on("data", line);
tunnel.stderr.on("data", line);
