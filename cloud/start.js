const { connect, open } = require("./store");
const { start } = require("./runtime");
async function main() {
  const e = process.env;
  e.PUBLIC_URL ||= e.RENDER_EXTERNAL_URL;
  if (
    e.NODE_ENV !== "production" ||
    !e.PUBLIC_URL?.startsWith("https://") ||
    !e.BRDES_JOB_TOKEN ||
    e.BRDES_JOB_TOKEN.length < 32
  )
    throw Error("Missing configuration");
  const pool = connect();
  const store = await open(pool, e.BRDES_CLOUD_KEY);
  const cloud = await start(store);
  process.on("exit", () => {
    try {
      cloud.clean();
    } catch {}
  });
  await require("../server")(cloud);
}
main().catch(() => {
  console.error(
    "Cloud startup failed. Verify the database URL, secrets, migration and HTTPS origin. No empty database was created.",
  );
  process.exit(1);
});
