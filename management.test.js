const fs = require("node:fs"),
  assert = require("node:assert/strict"),
  Excel = require("exceljs"),
  { chromium } = require("playwright-core");
const base = "http://127.0.0.1:3229",
  boot = "private/ops-" + process.pid + ".txt";
const child = require("node:child_process").spawn(
  process.execPath,
  ["server.js"],
  {
    env: {
      ...process.env,
      PORT: "3229",
      HOST: "127.0.0.1",
      DB: ":memory:",
      BOOT: boot,
      SMTP_URL: "",
    },
  },
);
child.stderr.pipe(process.stderr);
let browser;
async function test() {
  await new Promise((resolve) => child.stdout.once("data", resolve));
  browser = await chromium.launch({ channel: "chrome" });
  const p = await browser.newPage({ viewport: { width: 375, height: 810 } });
  const errors = [];
  p.on("pageerror", (e) => {
    errors.push(e.message);
    console.log(e.message);
  });
  p.setDefaultTimeout(5000);
  const post = async (action, data = {}, status = 200, ctx = p) => {
    const r = await ctx.request.post(base + "/api/" + action, { data });
    const body = await r.json();
    assert.equal(r.status(), status, action + " " + body.error);
    return body;
  };
  const [phone, password] = fs.readFileSync(boot, "utf8").split("\n");
  await post("login", { phone, password });
  await post("institution", {
    college: "Central College",
    university: "River University",
  });
  await post("manageCollege", {
    id: 1,
    level: "University",
    mode: "rename",
    name: "Test University",
  });
  await post("manageCollege", { id: 1, level: "College", mode: "archive" });
  const csv =
    "name,phone,university,college,course,admissionNumber,batch,studyGroup,email,admitted\nAsha Rao,9876100123,Test University,Central College,B.Sc.,001,2025,MPC,,2025-05-02";
  const payload = { format: "csv", file: Buffer.from(csv).toString("base64") };
  assert.equal((await post("previewImport", payload)).errors.length, 1);
  await post("manageCollege", { id: 1, level: "College", mode: "restore" });
  await p.goto(base);
  const click = (act) => p.click('[data-act="' + act + '"]');
  const submit = () => p.click("dialog .primary");
  const width = async () =>
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  await p.waitForSelector(".toolstrip");
  await width();
  await click("bulk");
  await p.setInputFiles("#bulkFile", {
    name: "students.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csv),
  });
  await submit();
  await p.waitForSelector("#register");
  await submit();
  await p.waitForSelector("#list .detail");
  assert.equal((await post("register", payload)).errors.length, 1);
  const template = await p.request.get(base + "/files/template/0");
  const book = new Excel.Workbook();
  await book.xlsx.load(await template.body());
  book.worksheets[0].addRow([
    "Ravi K",
    "9876100124",
    "Test University",
    "Central College",
    "BA",
    "002",
    "2025",
    "HEC",
  ]);
  const xlsx = {
    format: "xlsx",
    file: Buffer.from(await book.xlsx.writeBuffer()).toString("base64"),
  };
  assert.equal((await post("register", xlsx)).ids.length, 1);
  const student = await browser.newPage();
  const invite = await post("invite", { id: 2 });
  const auth = { phone: "9876100123", password: "test-password-123" };
  await post(
    "reset",
    { token: invite.link.split("=")[1], password: auth.password },
    200,
    student,
  );
  const login = () => post("login", auth, 200, student);
  await login();
  await post("logs", {}, 403, student);
  await post("lifecycle", { id: 2, life: "Suspended" });
  await post("data", {}, 401, student);
  await post("login", auth, 400, student);
  for (const life of ["Discontinued", "Completed", "Active"])
    await post("lifecycle", { id: 2, life });
  await login();
  await post("academic", { type: "Semester", name: "Sem 1" });
  await post("save", {
    kind: "Exams",
    student: 2,
    title: "English",
    semester: "Sem 1",
    date: "2025-06-01",
    time: "10:00",
    marks: 22,
    maximum: 100,
    result: "Failed",
  });
  await post("retake", { id: 1, date: "2025-09-01", time: "10:00" });
  const exam = (await post("data")).records[0];
  assert.equal(exam.backlog, 1);
  await post("save", { ...exam, marks: 65, result: "Passed" });
  assert.equal((await post("data")).records[0].backlog, 0);
  assert.equal((await post("data")).attempts[0].marks, 22);
  await post("save", {
    kind: "Fees",
    student: 2,
    title: "Term 1",
    total: 1200,
    paid: 0,
    date: "2025-09-01",
  });
  await p.reload();
  await p.click('nav [data-id="Fees"]');
  await p.click("#list .detail");
  await click("pay");
  await p.fill("[name=amount]", "250.50");
  await submit();
  await p.waitForSelector("dialog .file-link");
  await click("close");
  const pay = {
    id: 2,
    request: "once",
    method: "Cash",
    amount: "100",
    paidOn: "2025-08-01",
  };
  await post("payment", pay);
  await post("payment", pay, 400);
  await post("payment", { ...pay, request: "large", amount: "1300" }, 400);
  const data = await post("data");
  assert.equal(data.payments.length, 2);
  assert.equal(data.students.find((s) => s.id === 2).balance, 84950);
  const pdf = await student.request.get(base + "/files/receipt/1");
  assert.equal((await pdf.body()).subarray(0, 4).toString(), "%PDF");
  assert.equal(
    (await student.request.get(base + "/files/xlsx/0")).status(),
    403,
  );
  const exported = new Excel.Workbook();
  await exported.xlsx.load(
    await (await p.request.get(base + "/files/xlsx/1")).body(),
  );
  assert.equal(exported.getWorksheet("College performance"), undefined);
  for (const sheet of exported.worksheets) {
    assert.equal(sheet.getImages().length, 1);
    assert.match(sheet.getCell("B1").value, /BRDES Open School/);
  }
  assert.equal(exported.getWorksheet("Students").rowCount, 6);
  assert.equal(exported.getWorksheet("Transactions").rowCount, 6);
  assert.match((await pdf.body()).toString("latin1"), /\/Subtype \/Image/);
  const filtered = new Excel.Workbook();
  await filtered.xlsx.load(
    await (await p.request.get(base + "/files/xlsx/1?from=2099-01-01")).body(),
  );
  assert.equal(filtered.getWorksheet("Transactions").rowCount, 4);
  const report = await (await p.request.get(base + "/files/pdf/0")).body();
  assert.equal(report.subarray(0, 4).toString(), "%PDF");
  assert.match(report.toString("latin1"), /\/Subtype \/Image/);
  const upload = {
    kind: "certificate",
    file: fs.readFileSync("public/logo.png").toString("base64"),
    label: "Test",
  };
  await post("document", upload, 200, student);
  const doc = (await post("data")).documents[0];
  await post("review", {
    id: doc.id,
    version: doc.updated,
    decision: "Resubmit",
    feedback: "Upload a clearer copy",
  });
  assert.equal(
    (await post("data", {}, 200, student)).documents[0].review,
    "Resubmit",
  );
  await post("document", { ...upload, id: doc.id }, 200, student);
  await post(
    "review",
    { id: doc.id, version: doc.updated, decision: "Approved" },
    400,
  );
  const updated = (await post("data")).documents[0];
  assert.equal(updated.review, "Pending");
  await post("review", {
    id: doc.id,
    version: updated.updated,
    decision: "Approved",
  });
  assert.equal((await post("data")).documents[0].review, "Approved");
  await p.reload();
  for (const act of ["institution", "academics", "logs", "reports", "reviews"]) {
    await click(act);
    await p.waitForSelector("dialog[open]");
    await width();
    await click("close");
  }
  await p.setViewportSize({ width: 1280, height: 800 });
  await width();
  assert((await post("logs")).logs.length >= 12);
  await post("plan", {
    student: 3,
    amount: "1000",
    date: "2026-01-31",
    title: "Tuition",
    count: 3,
  });
  const plan = (await post("data")).records.filter((x) => x.student === 3);
  assert.deepEqual(
    plan.map((x) => x.date),
    ["2026-01-31", "2026-02-28", "2026-03-31"],
  );
  assert.equal(
    plan.reduce((s, x) => s + x.total, 0),
    100000,
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS institutions, CSV/XLSX, lifecycle, retakes, payments, receipts, exports, reviews, logs",
  );
}
test()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    child.kill();
    if (browser) await browser.close();
    if (fs.existsSync(boot)) fs.unlinkSync(boot);
  });
