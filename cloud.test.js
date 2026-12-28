const { PGlite } = require("@electric-sql/pglite");
const { DatabaseSync } = require("node:sqlite");
const fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path"),
  crypto = require("node:crypto");
const { once } = require("node:events");
const assert = require("node:assert/strict");
const { open } = require("./cloud/store");
const { start } = require("./cloud/runtime");
const launch = require("./server");
async function test() {
  const pooler = require("./cloud/store").connect({
    SUPABASE_DB_URL: "postgresql://test.pooler.supabase.com:5432/postgres",
  });
  assert.equal(pooler.options.ssl.rejectUnauthorized, true);
  const root = new crypto.X509Certificate(pooler.options.ssl.ca);
  assert.ok(root.ca && root.verify(root.publicKey));
  assert.equal(root.subject.includes("Supabase Root 2021 CA"), true);
  await pooler.end();
  const { configure } = require("./cloud/start");
  const config = {
    RENDER: "true",
    RENDER_EXTERNAL_URL: "https://example.onrender.com",
    BRDES_CLOUD_KEY: crypto.randomBytes(32).toString("hex"),
    SUPABASE_DB_URL:
      "postgresql://postgres:" +
      crypto.randomUUID() +
      "@example.supabase.com:5432/postgres",
  };
  configure(config);
  assert.equal(config.NODE_ENV, "production");
  assert.equal(config.HOST, "0.0.0.0");
  assert.throws(() => configure({ ...config, BRDES_CLOUD_KEY: "" }));
  assert.throws(() =>
    configure({ ...config, PUBLIC_URL: "http://example.org" }),
  );
  const pg = new PGlite();
  const pool = {
    query: (...args) => pg.query(...args),
    connect: async () => ({
      query: (...args) => pg.query(...args),
      release() {},
    }),
  };
  const key = crypto.randomBytes(32).toString("hex"),
    doc = crypto.randomBytes(32),
    store = await open(pool, key);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cloud-check-"));
  const file = path.join(dir, "school.db");
  const phone = "9000000000",
    password = crypto.randomUUID(),
    salt = crypto.randomUUID();
  const seed = new DatabaseSync(file);
  seed.exec(
    "CREATE TABLE users(id INTEGER PRIMARY KEY AUTOINCREMENT,email TEXT UNIQUE COLLATE NOCASE,name TEXT,role TEXT,password TEXT,course TEXT,phone TEXT,dob TEXT,address TEXT,certificate TEXT)",
  );
  seed
    .prepare(
      "INSERT INTO users(name,role,phone,password,certificate) VALUES('Demo','admin',?,?,'')",
    )
    .run(
      phone,
      salt + ":" + crypto.scryptSync(password, salt, 64).toString("hex"),
    );
  seed.close();
  await store.save(file, doc, true);
  await assert.rejects((await open(pool, key)).save(file, doc));
  await assert.rejects(
    start(await open(pool, crypto.randomBytes(32).toString("hex")), {}),
  );
  const stale = await open(pool, key);
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "old-version-"));
  await stale.load(scratch);
  Object.assign(process.env, {
    NODE_ENV: "test",
    PUBLIC_URL: "http://localhost",
    PORT: "0",
    HOST: "127.0.0.1",
    SMTP_URL: "",
    RESEND_API_KEY: "",
    NOTIFICATIONS_LIVE: "no",
    BRDES_JOB_TOKEN: crypto.randomUUID(),
  });
  const cloud = await start(store, process.env, () => {});
  let server = await launch(cloud);
  if (!server.listening) await once(server, "listening");
  let origin = "http://127.0.0.1:" + server.address().port;
  let cookie = "";
  async function post(action, body = {}, code = 200) {
    const res = await fetch(origin + "/api/" + action, {
      method: "POST",
      headers: { "Content-Type": "application/json", cookie },
      body: JSON.stringify(body),
    });
    if (res.headers.has("set-cookie"))
      cookie = res.headers.get("set-cookie").split(";")[0];
    const result = await res.json();
    assert.equal(res.status, code, action + " " + result.error);
    return result;
  }
  await post("login", { phone, password });
  await post("institution", {
    college: "Demo College",
    university: "Demo University",
  });
  await post("save", {
    kind: "Students",
    name: "Test Student",
    course: "BCom",
    collegeId: 1,
    phone: "9876543210",
  });
  const student = (await post("data")).students[0].id;
  await post("save", {
    kind: "Fees",
    student,
    title: "Tuition",
    date: "2030-01-05",
    total: 2000,
    paid: 500,
    paidOn: "2025-01-01",
    method: "Cash",
  });
  const bytes = Buffer.concat([
    Buffer.from("%PDF-1.4\n"),
    crypto.randomBytes(270000),
    Buffer.from("\n%%EOF"),
  ]);
  await post("issue", {
    kind: "Hall ticket",
    label: "Semester 1",
    student,
    file: bytes.toString("base64"),
  });
  await post("backup");
  const jobToken = process.env.BRDES_JOB_TOKEN;
  delete process.env.BRDES_JOB_TOKEN;
  assert.equal(
    (
      await fetch(origin + "/jobs/maintenance", {
        method: "POST",
        headers: { authorization: "Bearer undefined" },
      })
    ).status,
    403,
  );
  process.env.BRDES_JOB_TOKEN = jobToken;
  assert.equal(
    (await fetch(origin + "/jobs/maintenance", { method: "POST" })).status,
    403,
  );
  assert.equal(
    (
      await fetch(origin + "/jobs/maintenance", {
        method: "POST",
        headers: { authorization: "Bearer " + process.env.BRDES_JOB_TOKEN },
      })
    ).status,
    204,
  );
  const restored = await open(pool, key);
  const restoredDir = fs.mkdtempSync(path.join(os.tmpdir(), "restart-"));
  await restored.load(restoredDir);
  assert.equal(restored.status().count, 2);
  const check = new DatabaseSync(path.join(restoredDir, "school.db"), {
    readOnly: true,
  });
  assert.equal(
    check.prepare("SELECT amount FROM payments").get().amount,
    50000,
  );
  assert.equal(
    check.prepare("SELECT name FROM users WHERE role='student'").get().name,
    "Test Student",
  );
  assert.equal(
    check.prepare("SELECT length(body) n FROM issued").get().n,
    bytes.length + 28,
  );
  const backup = require("./backup");
  const archiveDir = path.join(dir, "archives"),
    backupKey = path.join(dir, "backup.key");
  await backup.schedule(check, doc, archiveDir, backupKey).create();
  check.close();
  const target = path.join(dir, "verified");
  await backup.restore(
    path.join(archiveDir, fs.readdirSync(archiveDir)[0]),
    target,
    backupKey,
    true,
  );
  const verified = new DatabaseSync(path.join(target, "school.db"), {
    readOnly: true,
  });
  assert.equal(verified.prepare("SELECT count(*) n FROM sessions").get().n, 0);
  assert.equal(
    verified.prepare("SELECT amount FROM payments").get().amount,
    50000,
  );
  verified.close();
  for (const name of ["school.db", "documents.key"])
    fs.unlinkSync(path.join(target, name));
  fs.rmdirSync(target);
  fs.unlinkSync(path.join(archiveDir, fs.readdirSync(archiveDir)[0]));
  fs.rmdirSync(archiveDir);
  fs.unlinkSync(backupKey);
  assert.deepEqual(
    fs.readFileSync(path.join(restoredDir, "documents.key")),
    doc,
  );
  await assert.rejects(stale.save(file, doc));
  await new Promise((done) => server.close(done));
  server = await launch(
    await start(await open(pool, key), process.env, () => {}),
  );
  if (!server.listening) await once(server, "listening");
  origin = "http://127.0.0.1:" + server.address().port;
  assert.equal((await post("data")).students[0].id, student);
  const res = await fetch(origin + "/files/issued/1", { headers: { cookie } });
  assert.ok(Buffer.from(await res.arrayBuffer()).equals(bytes));
  const old = pool.connect;
  pool.connect = async () => {
    throw Error("Simulated lost connection");
  };
  await post("institution", { university: "Another", college: "Lost" }, 503);
  pool.connect = old;
  assert.equal((await fetch(origin + "/healthz")).status, 503);
  await new Promise((done) => server.close(done));
  await pg.close();
  for (const folder of [dir, restoredDir, scratch]) {
    for (const f of ["school.db", "documents.key"])
      fs.rmSync(path.join(folder, f), { force: true });
    fs.rmdirSync(folder);
  }
  console.log(
    "PASS Postgres cloud snapshots, encrypted files, payments, stale writers, scheduler and unavailable storage",
  );
}
test()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
