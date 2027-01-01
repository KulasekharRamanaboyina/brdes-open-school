const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");
const { schedule, restore } = require("./backup");
async function test() {
  const dir = fs.mkdtempSync(path.resolve("private", "drill-"));
  const at = (name) => path.join(dir, name);
  const db = new DatabaseSync(":memory:");
  db.exec(
    "CREATE TABLE sessions(id);INSERT INTO sessions VALUES(1);CREATE TABLE resets(id);CREATE TABLE deliveries(status);INSERT INTO deliveries VALUES('Queued');CREATE TABLE documents(student,kind,body);CREATE TABLE issued(student,kind,body);CREATE TABLE announcement_files(announcement,body);CREATE TABLE payment_proofs(receipt,body);",
  );
  const dk = crypto.randomBytes(32),
    iv = crypto.randomBytes(12),
    cipher = crypto.createCipheriv("aes-256-gcm", dk, iv);
  cipher.setAAD(Buffer.from("1:aadhaar"));
  db.exec(
    "CREATE TABLE users(role,password); INSERT INTO users VALUES('admin','test-only');",
  );
  db.prepare("INSERT INTO documents VALUES(1,'aadhaar',?)").run(
    Buffer.concat([
      iv,
      cipher.update("test image"),
      cipher.final(),
      cipher.getAuthTag(),
    ]),
  );
  const seal = crypto.createCipheriv("aes-256-gcm", dk, Buffer.alloc(12, 7));
  seal.setAAD(Buffer.from("4:announcement"));
  db.prepare("INSERT INTO announcement_files VALUES(4,?)").run(
    Buffer.concat([Buffer.alloc(12, 7), seal.update("notice file"), seal.final(), seal.getAuthTag()]),
  );
  const proof = crypto.createCipheriv("aes-256-gcm", dk, Buffer.alloc(12, 8));
  proof.setAAD(Buffer.from("6:proof"));
  db.prepare("INSERT INTO payment_proofs VALUES(6,?)").run(
    Buffer.concat([Buffer.alloc(12, 8), proof.update("payment proof"), proof.final(), proof.getAuthTag()]),
  );
  const key = at("recovery.key");
  const b = schedule(db, dk, at("snapshots"), key);

  await b.start();
  while (b.status().active) await new Promise((r) => setTimeout(r, 20));
  assert.equal(b.status().count, 1);
  for (let i = 0; i < 14; i++) await b.create();
  assert.equal(b.status().count, 14);
  const file = at("snapshots/" + fs.readdirSync(at("snapshots"))[0]);
  const encrypted = fs.readFileSync(file);
  assert(!encrypted.includes("SQLite format"));
  await restore(file, at("restored"), key);
  assert.deepEqual(fs.readFileSync(at("restored/documents.key")), dk);
  const copy = new DatabaseSync(at("restored/school.db"));
  assert.equal(copy.prepare("SELECT count(*) n FROM sessions").get().n, 0);
  assert.equal(
    copy.prepare("SELECT status FROM deliveries").get().status,
    "Skipped",
  );
  assert.equal(copy.prepare("SELECT count(*) n FROM documents").get().n, 1);
  copy.close();
  const migrate = require("./oracle-restore.cjs");
  fs.copyFileSync(file, at("school.brdes"));
  fs.copyFileSync(key, at("backup.key"));
  await migrate(dir, dir);
  assert.deepEqual(fs.readFileSync(at("current/documents.key")), dk);
  await assert.rejects(migrate(dir, dir), /already exists/);
  await assert.rejects(restore(file, at("restored"), key));
  encrypted[80] ^= 1;
  fs.writeFileSync(at("tampered"), encrypted);
  await assert.rejects(restore(at("tampered"), at("bad"), key));
  assert(!fs.existsSync(at("bad")));
  // Unreadable attachments fail verification; older archives have no such table.
  const newest = () => at("snapshots/" + fs.readdirSync(at("snapshots")).sort().at(-1));
  db.exec("UPDATE announcement_files SET announcement=5");
  await b.create();
  await assert.rejects(restore(newest(), at("mismatch"), key));
  db.exec("UPDATE announcement_files SET announcement=4; UPDATE payment_proofs SET receipt=7");
  await b.create();
  await assert.rejects(restore(newest(), at("proof"), key));
  db.exec("DROP TABLE announcement_files; DROP TABLE payment_proofs");
  await b.create();
  await restore(newest(), at("older"), key);
  db.close();
  if (
    path.dirname(dir) === path.resolve("private") &&
    path.basename(dir).startsWith("drill-")
  )
    fs.rmSync(dir, { recursive: true, force: true });
  console.log(
    "PASS encrypted backup, rotation, restore, session cleanup and tamper rejection",
  );
}
test();
