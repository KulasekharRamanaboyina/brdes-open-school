const assert = require("node:assert/strict");
const db = new (require("node:sqlite").DatabaseSync)(":memory:");
const run = (s, ...p) => db.prepare(s).run(...p),
  one = (s, ...p) => db.prepare(s).get(...p),
  all = (s, ...p) => db.prepare(s).all(...p);
db.exec(`CREATE TABLE users(id INTEGER PRIMARY KEY,phone TEXT);
INSERT INTO users VALUES(1,'9000000000');
CREATE VIEW profiles AS SELECT *,0 expired,'Active' life,'student' role FROM users;
CREATE TABLE records(id INTEGER PRIMARY KEY,student INTEGER,kind TEXT,date TEXT,total INTEGER,paid INTEGER,result TEXT,title TEXT,time TEXT);
INSERT INTO records VALUES(1,1,'Fees','2030-01-10',10000,3000,NULL,'Tuition',''),(2,1,'Exams','2030-01-10',NULL,NULL,'Pending','English','10:30');`);
let day = "2030-01-03";
const sent = [];
const service = require("./notifications")({
  db,
  run,
  one,
  all,
  check: assert,
  today: () => day,
  env: {
    TWILIO_ACCOUNT_SID: "test",
    TWILIO_AUTH_TOKEN: "test",
    TWILIO_SMS_FROM: "BRDES",
    TWILIO_WHATSAPP_FROM: "+1000",
    TWILIO_CONTENT_SID: "HX",
    NOTIFICATIONS_LIVE: "yes",
  },
  send: async (url, o) => {
    sent.push(Object.fromEntries(o.body));
    return { ok: true };
  },
});
const u = { role: "student", id: 1, phone: "9000000000" };
async function test() {
  service.action("preferences", u, { sms: "yes", whatsapp: "yes" });
  service.reminders();
  service.reminders();
  assert.equal(service.data(u).notices.length, 2);
  await service.deliver();
  await service.deliver();
  assert.equal(sent.length, 4);
  assert(
    sent.some(
      (x) => x.To === "whatsapp:+919000000000" && x.ContentSid === "HX",
    ),
  );
  assert(sent.some((x) => x.Body?.includes("70.00")));
  for (const d of ["07", "09", "10", "11", "12", "17"]) {
    day = "2030-01-" + d;
    service.reminders();
  }
  assert.equal(service.data(u).notices.length, 10);
  run("UPDATE records SET paid=total");
  await service.deliver();
  assert.equal(sent.length, 4);
  service.reminders("2030-01-24");
  assert.equal(service.data(u).notices.length, 10);
  console.log(
    "PASS reminders, deduplication, paid suppression and mock SMS/WhatsApp",
  );
}
test();
