const { connect, open } = require("./store");
const { start } = require("./runtime");
let stage = "configuration";
function configure(e) {
  e.NODE_ENV ||= "production";
  if (e.RENDER === "true") e.HOST ||= "0.0.0.0";
  stage = "NODE_ENV must be production";
  if (e.NODE_ENV !== "production") throw Error();
  stage = "check PUBLIC_URL or RENDER_EXTERNAL_URL (HTTPS origin only)";
  e.PUBLIC_URL = (e.PUBLIC_URL || e.RENDER_EXTERNAL_URL || "")
    .trim()
    .replace(/\/$/, "");
  if (
    !e.PUBLIC_URL.startsWith("https://") ||
    new URL(e.PUBLIC_URL).origin !== e.PUBLIC_URL
  )
    throw Error();
  stage = "check BRDES_CLOUD_KEY (64 hex characters)";
  e.BRDES_CLOUD_KEY = (e.BRDES_CLOUD_KEY || "").trim();
  if (!/^[a-f0-9]{64}$/i.test(e.BRDES_CLOUD_KEY)) throw Error();
  stage = "check SUPABASE_DB_URL (full session pooler URI)";
  e.SUPABASE_DB_URL = (e.SUPABASE_DB_URL || "").trim();
  const url = new URL(e.SUPABASE_DB_URL);
  if (
    !url.username ||
    !url.password ||
    url.hash ||
    url.pathname !== "/postgres"
  )
    throw Error();
}
async function main() {
  const e = process.env;
  configure(e);
  if ((e.BRDES_JOB_TOKEN || "").trim().length < 32)
    console.warn(
      "External maintenance disabled. BRDES_JOB_TOKEN requires at least 32 characters.",
    );
  const pool = connect();
  stage = "Supabase connection or schema access";
  const store = await open(pool, e.BRDES_CLOUD_KEY);
  stage =
    "snapshot recovery (check imported database and matching BRDES_CLOUD_KEY)";
  const cloud = await start(store);
  process.on("exit", () => {
    try {
      cloud.clean();
    } catch {}
  });
  stage = "application initialization";
  const launch = require("../server");
  stage = "application initialization or first Supabase write";
  await launch(cloud);
}
module.exports = { configure };
if (require.main === module)
  main().catch((error) => {
    const code = /^[A-Z0-9_]{3,48}$/.test(error.code || "")
      ? " (" + error.code + ")"
      : "";
    console.error("BRDES startup failed at " + stage + code);
    process.exit(1);
  });
