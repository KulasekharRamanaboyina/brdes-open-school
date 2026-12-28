const assert = require("node:assert/strict"),
  fs = require("fs"),
  { spawn } = require("child_process"),
  { chromium } = require("playwright-core");
const base = "http://127.0.0.1:3218",
  boot = "private/test-" + process.pid + ".txt";
const child = spawn(process.execPath, ["server.js"], {
  env: {
    ...process.env,
    PORT: "3218",
    HOST: "127.0.0.1",
    BOOT: boot,
    DB: ":memory:",
    SMTP_URL: "",
    ADMIN_EMAIL: "",
    ADMIN_PHONE: "9000000000",
  },
});
child.stderr.pipe(process.stderr);
let browser;
async function checkHover(page, selector) {
  const item = page.locator(selector).first();
  await page.mouse.move(1, 1);
  await item.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(240);
  const box = await item.boundingBox();
  const point = [box.x + box.width / 2, box.y + box.height - 1];
  await page.mouse.move(...point);
  await page.waitForTimeout(260);
  const edge = await item.boundingBox();
  await page.mouse.move(point[0], box.y + box.height / 2);
  await page.waitForTimeout(260);
  const center = await item.boundingBox();
  assert.deepEqual(edge, box, selector + " moved at the hover boundary");
  assert.deepEqual(center, box, selector + " changed size on hover");
  await page.mouse.move(1, 1);
}
async function run() {
  await new Promise((resolve) => child.stdout.once("data", resolve));
  browser = await chromium.launch({ channel: "chrome" });
  const p = await browser.newPage({ viewport: { width: 360, height: 800 } });
  p.setDefaultTimeout(4000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const [phone, password] = fs.readFileSync(boot, "utf8").split("\n");
  const fill = (n, v) => p.fill('[name="' + n + '"]', v);
  const click = (s) => p.click(s);
  const width = async () =>
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  await p.goto(base);
  await p.waitForSelector("#school-intro", { state: "detached" });
  const desktop = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  await desktop.route("**/api/data", async route => {
    await pending;
    await route.continue();
  });
  await desktop.goto(base);
  await desktop.waitForTimeout(1700);
  assert.ok(await desktop.isVisible("#school-intro"));
  release();
  await desktop.waitForSelector("#school-intro", { state: "detached", timeout: 4000 });
  assert.ok(await desktop.isVisible('[name="phone"]'));
  await desktop.close();
  for (const options of [
    { viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" },
    { viewport: { width: 360, height: 800 }, reducedMotion: "reduce" },
  ]) {
    const preview = await browser.newPage(options);
    await preview.goto(base);
    assert.equal(await preview.locator("#school-intro").count(), 0);
    await preview.close();
  }
  await fill("phone", phone);
  await fill("password", password);
  await width();
  await click(".primary");
  await p.waitForSelector(".stats");
  await width();
  assert.equal(await p.locator(".tabs button").count(), 6);
  assert.equal(await p.locator('.tabs svg[fill="currentColor"]').count(), 6);
  assert(
    await p
      .locator(".tabs button")
      .evaluateAll((buttons) =>
        buttons.every((b) => b.offsetWidth >= 44 && b.offsetHeight >= 44),
      ),
  );
  await click('[data-act="dataset"]');
  await width();
  assert.equal(await p.innerText(".metric strong"), "36");
  assert.equal(await p.innerText(".hero p"), "All dates");
  const firstDay = await p.evaluate(
    () => state.students.map((x) => x.admitted).sort()[0],
  );
  await fill("toDate", firstDay);
  await click('[data-act="applyPeriod"]');
  assert.equal(await p.innerText(".metric strong"), "1");
  await fill("fromDate", firstDay);
  await click('[data-act="applyPeriod"]');
  assert.equal(await p.innerText(".metric strong"), "1");
  await click('.metric[data-id="Students"]');
  assert.equal(await p.locator("#list .detail").count(), 1);
  await click('.tabs [data-id="Dashboard"]');
  await fill("fromDate", "2099-01-01");
  await click('[data-act="applyPeriod"]');
  assert.match(await p.innerText("#toast"), /To date/);
  await fill("toDate", "");
  await click('[data-act="applyPeriod"]');
  assert.equal(await p.innerText(".metric strong"), "0");
  await click('[data-act="resetPeriod"]');
  assert.equal(await p.innerText(".metric strong"), "36");
  await width();
  await checkHover(p, ".detail");
  await checkHover(p, ".metric");
  await p.selectOption("#universityFilter", "Valley Open University");
  assert.equal(await p.innerText(".metric strong"), "18");
  await p.selectOption("#collegeFilter", "1");
  assert.equal(await p.innerText(".metric strong"), "9");
  await p.selectOption("#universityFilter", "");
  assert.equal(await p.innerText('.metric[data-scope="Expired"] strong'), "6");
  assert.equal(await p.locator(".analysis").count(), 8);
  const overdue = await p.innerText('[data-scope="Overdue"] b');
  assert.equal(
    overdue,
    await p.evaluate(() =>
      money(
        rows("Fees").reduce(
          (n, x) => n + (x.date < today() ? x.total - x.paid : 0),
          0,
        ),
      ),
    ),
  );
  await click('[data-scope="Overdue"]');
  assert((await p.locator(".detail").count()) > 0);
  assert.equal(
    await p.locator('[data-act="add"],[data-act="edit"]').count(),
    0,
  );
  await click(".detail");
  assert.equal(await p.locator('[data-act="modify"]').count(), 0);
  await click('[data-act="close"]');
  await click('.tabs [data-id="Dashboard"]');
  await click(".course-bar");
  assert.equal(await p.locator(".detail").count(), 12);
  assert.equal(await p.locator(".source,.institutions,.toolstrip").count(), 0);
  await click('.tabs [data-id="Dashboard"]');
  await click('[data-act="dataset"]');
  await p.waitForSelector(".source:not(.sample)");
  assert.equal(await p.innerText(".metric strong"), "0");
  await p.hover('.tabs [data-id="Students"]');
  assert.equal(
    await p
      .locator("nav")
      .evaluate((nav) => nav.getAnimations({ subtree: true }).length),
    0,
  );
  await p.focus('.tabs [data-id="Dashboard"]');
  await p.keyboard.press("ArrowRight");
  await p.keyboard.press("Enter");
  await p.waitForSelector('.tabs [data-id="Students"][aria-current="page"]');
  for (const tab of ["Students", "Fees", "Exams", "Dates", "Results"]) {
    await click('.tabs [data-id="' + tab + '"]');
    assert.equal(
      await p.locator(".source,.institutions,.toolstrip").count(),
      0,
    );
  }
  await click('.tabs [data-id="Dashboard"]');
  assert.equal(await p.locator(".source,.institutions,.toolstrip").count(), 3);
  await click('[data-act="institution"]');
  await fill("university", "Test University");
  await fill("college", "First College");
  await click("dialog .primary");
  await p.waitForSelector("dialog", { state: "hidden" });
  await click('[data-act="institution"]');
  await fill("university", "Another University");
  await fill("college", "First College");
  await click("dialog .primary");
  await p.waitForSelector("dialog", { state: "hidden" });
  await click('.tabs [data-id="Students"]');
  await click('[data-act="add"]');
  assert.equal(await p.innerText("#placementUniversity"), "Another University");
  await p.selectOption("#placementCollege", "");
  assert.equal(
    await p.innerText("#placementUniversity"),
    "Select a college to see its university",
  );
  await p.selectOption("#placementCollege", {
    label: "First College · Test University",
  });
  assert.equal(await p.innerText("#placementUniversity"), "Test University");
  async function upload() {
    await p.setInputFiles("#picture", "public/logo.png");
    await p.waitForSelector('.preview img[alt="Photo preview"]');
    await width();
  }
  await upload();
  await fill("name", "Asha Reddy");
  await fill("phone", "9876543210");
  await fill("course", "Secondary");
  await fill("admissionNumber", "00123/A");
  await fill("batch", "2025–2028");
  await fill("studyGroup", "MPC");
  await click("dialog .primary");
  const token = (await p.inputValue("dialog [readonly]")).split("=")[1];
  await click('[data-act="close"]');
  await width();
  await click(".detail");
  await click('[data-act="modify"]');
  assert.equal(await p.inputValue("#placementCollege"), "1");
  assert.equal(await p.inputValue("[name=admissionNumber]"), "00123/A");
  assert.equal(await p.inputValue("[name=batch]"), "2025–2028");
  assert.equal(await p.inputValue("[name=studyGroup]"), "MPC");
  assert.equal(await p.innerText("#placementUniversity"), "Test University");
  await p.selectOption("#placementCollege", "2");
  assert.equal(await p.innerText("#placementUniversity"), "Another University");
  await click('dialog[open] [data-act="close"]');
  await p.setViewportSize({ width: 1280, height: 800 });
  await click('main nav [data-id="Dashboard"]');
  await click('[data-act="dataset"]');
  await width();
  await checkHover(p, ".detail");
  await checkHover(p, ".metric");
  await click('[data-scope="Certified"]');
  assert.equal(await p.locator(".detail").count(), 8);
  await click('.tabs [data-id="Dashboard"]');
  await click('[data-act="dataset"]');
  await p.waitForSelector(".source:not(.sample)");
  await click('.metric[data-scope="Outstanding"]');
  await click(".chip");
  await width();
  await click('[data-act="account"]');
  await click('[data-act="photo"]');
  await upload();
  await click("dialog .primary");
  await p.waitForSelector("header img.avatar");
  assert.equal(
    await p.locator("header img.avatar").evaluate(async (img) => {
      await img.decode();
      return img.naturalWidth;
    }),
    256,
  );
  const request = async (ctx, action, data = {}, status = 200) => {
    const r = await ctx.post(base + "/api/" + action, { data });
    const j = await r.json();
    assert.equal(r.status(), status, action + " " + j.error);
    return j;
  };
  const admin = (...a) => request(p.request, ...a);
  const s = await browser.newPage({
    viewport: { width: 375, height: 812 },
    hasTouch: true,
  });
  s.setDefaultTimeout(4000);
  s.on("pageerror", (e) => errors.push(e.message));
  const student = (...a) => request(s.request, ...a);
  const credentials = {
    phone: "+91 98765 43210",
    password: "sample-long-password",
  };
  await student("reset", { token, ...credentials });
  await student("reset", { token, ...credentials }, 400);
  await student(
    "login",
    { email: "asha@example.org", password: credentials.password },
    400,
  );
  assert.equal((await s.request.get(base + "/photo/2")).status(), 404);
  await student("login", credentials);
  assert.equal((await s.request.get(base + "/photo/2")).status(), 200);
  assert.equal((await s.request.get(base + "/photo/1")).status(), 404);
  await student("photo", { id: 2, photo: null }, 403);
  await admin("photo", { id: 2, photo: "invalid" }, 400);
  const prev = (await admin("data")).me.photoVersion;
  await click('[data-act="account"]');
  await click('[data-act="photo"]');
  await upload();
  await click("dialog .primary");
  await p.waitForSelector("dialog", { state: "hidden" });
  assert.notEqual((await admin("data")).me.photoVersion, prev);
  await click('[data-act="account"]');
  await click('[data-act="photo"]');
  await click('[data-act="removePhoto"]');
  await click("dialog .primary");
  await p.waitForSelector("dialog", { state: "hidden" });
  assert.equal((await p.request.get(base + "/photo/1")).status(), 404);
  await admin(
    "save",
    {
      kind: "Students",
      name: "Duplicate",
      course: "Test",
      collegeId: 1,
      phone: "09876543210",
    },
    400,
  );
  await admin("mobile", { phone: "9876543212", current: password });
  assert.equal((await admin("data")).me.phone, "9876543212");
  await student("delete", { kind: "Students", id: 2 }, 403);
  await student("institution", { university: "X", college: "Y" }, 403);
  await admin("institution", {
    university: "Other University",
    college: "Second College",
  });
  await admin(
    "save",
    {
      kind: "Students",
      phone: "9000000002",
      name: "Test",
      course: "BA",
      collegeId: 999,
    },
    400,
  );
  const details = { ...(await admin("data")).students[0], kind: "Students" };
  const record = {
    student: details.id,
    date: "2031-03-01",
    title: "Mathematics",
    kind: "Exams",
    time: "10:00",
    maximum: 100,
    result: "Pending",
  };
  await admin("save", record);
  await admin("save", {
    ...record,
    kind: "Fees",
    title: "Exam fee",
    total: 500,
    paid: 100,
  });
  await admin("save", {
    kind: "Students",
    name: "Another Student",
    collegeId: 2,
    phone: "9876543211",
    course: "Secondary",
  });
  await admin("save", {
    ...record,
    kind: "Dates",
    student: 3,
    title: "Private event",
  });
  await admin("save", {
    ...record,
    kind: "Dates",
    student: 0,
    title: "School day",
  });
  await admin("save", {
    kind: "Dates",
    collegeId: 1,
    student: 0,
    title: "First only",
    date: "2030-01-01",
  });
  await admin("save", {
    kind: "Dates",
    collegeId: 2,
    student: 0,
    title: "Second only",
    date: "2030-01-01",
  });
  const d = await student("data");
  assert.equal(d.me.college, "First College");
  assert.equal(d.me.university, "Test University");
  assert(!d.colleges);
  assert(d.records.some((r) => r.title === "First only"));
  assert(!d.records.some((r) => r.title === "Second only"));
  assert.equal(d.records.length, 4);
  assert.equal(d.students.length, 1);
  assert.equal(d.me.balance, 40000);
  await student("announce", { collegeId: 1, title: "Test", body: "Test" }, 403);
  await admin("announce", { collegeId: 2, title: "Other", body: "Private" });
  await p.reload();
  await p.click('[data-act="communications"]');
  await p.click('[data-act="compose"]');
  await p.selectOption("#announce [name=collegeId]", "1");
  await p.fill("#announce [name=title]", "Orientation");
  await p.fill("#announce [name=body]", "Meet on campus");
  await p.click("#announce .primary");
  await p.waitForSelector('dialog .history-item:has-text("Orientation")');
  await p.click('dialog [data-act="close"]');
  const news = (await student("inbox")).notices;
  assert.equal(news.length, 1);
  assert.equal(news[0].title, "Orientation");
  assert.equal(news[0].seen, null);
  const stream = await fetch(base + "/alerts/stream", {
    headers: {
      Cookie: (await s.context().cookies())
        .map((c) => c.name + "=" + c.value)
        .join("; "),
    },
  });
  assert.equal(stream.status, 200);
  const reader = stream.body.getReader();
  assert.match(
    new TextDecoder().decode((await reader.read()).value),
    /data: \d+/,
  );
  await reader.cancel();
  const progress = {
    student: details.id,
    application: "Approved",
    admission: "Confirmed",
    certification: "Ready",
    note: "Welcome",
  };
  await student("track", progress, 403);
  await admin("track", progress);
  const issued = {
    student: details.id,
    kind: "Hall ticket",
    label: "March exams",
    file: Buffer.from("%PDF-1.4\nTest document\n%%EOF").toString("base64"),
  };
  await student("issue", issued, 403);
  await p.reload();
  await p.click('.tabs [data-id="Students"]');
  await p.click('#list .detail[data-id="' + details.id + '"]');
  await p.click('[data-act="services"]');
  await p.click('[data-act="publishFile"]');
  await p.fill('#issue [name="label"]', issued.label);
  await p.setInputFiles("#issue input[type=file]", {
    name: "ticket.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(issued.file, "base64"),
  });
  await p.click("#issue .primary");
  await p.waitForSelector('dialog [data-act="withdrawFile"]');
  await p.click('dialog [data-act="close"]');
  await admin("issue", { ...issued, student: 3 });
  const files = (await student("data")).issued;
  assert.equal(files.length, 1);
  assert.equal((await s.request.get(base + "/files/issued/2")).status(), 404);
  assert.equal(
    (await s.request.get(base + "/files/issued/" + files[0].id)).status(),
    200,
  );
  await s.goto(base);
  await s.waitForSelector(".alert");
  await s.tap(".bell");
  await s.tap('[data-act="readOne"]');
  await s.waitForSelector("dialog .notice:not(.unread)");
  assert.ok((await student("inbox")).notices[0].seen);
  await s.tap('dialog [data-act="close"]');
  await s.tap('[data-act="tracking"]');
  assert.match(await s.innerText("dialog"), /Confirmed/);
  await s.tap('dialog [data-act="downloads"]');
  assert.match(await s.innerText("dialog"), /March exams/);
  await s.tap('dialog [data-act="close"]');
  await s.tap('[data-act="support"]');
  await s.tap('[data-act="ask"]');
  await s.fill('[name="subject"]', "Schedule");
  await s.fill('[name="message"]', "Is the timetable final?");
  await s.tap("#enquire .primary");
  await s.waitForSelector("text=Awaiting reply");
  await s.tap('dialog [data-act="close"]');
  const ticket = (await admin("data")).enquiries[0];
  await admin("respond", {
    student: ticket.student,
    id: ticket.id,
    reply: "Yes",
  });
  assert.equal((await student("data")).enquiries[0].reply, "Yes");
  await admin("withdraw", { student: details.id, id: files[0].id });
  assert.equal(
    (await s.request.get(base + "/files/issued/" + files[0].id)).status(),
    404,
  );
  assert.equal(await s.locator(".analysis,.source").count(), 0);
  assert.match(await s.innerText(".alert"), /Exam fee/);
  assert(
    await s.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  await checkHover(s, ".detail");
  await checkHover(s, ".metric");
  await s.tap('.tabs [data-id="Profile"]');
  for (const value of ["00123/A", "2025–2028", "MPC"])
    assert((await s.innerText(".content")).includes(value));
  await s.click('[data-act="personal"]');
  await s.tap("[data-calendar]");
  await s.selectOption(".calendar select[aria-label=Year]", "2024");
  await s.selectOption(".calendar select[aria-label=Month]", "1");
  assert(
    await s
      .locator(".calendar")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  );
  await s.tap('.calendar [data-date="2024-02-29"]');
  assert.equal(await s.inputValue("[name=dob]"), "2024-02-29");
  await s.fill("[name=dob]", "2004-05-10");
  await s.fill("[name=address]", "Kadapa");
  await s.click("dialog .primary");
  await s.waitForSelector("dialog", { state: "hidden" });
  async function uploadDoc(kind) {
    await s.click('[data-act="uploadDoc"][data-id="' + kind + '"]');
    if (kind === "certificate") await s.fill("[name=label]", "Class 10");
    else await s.check("[name=masked]");
    await s.setInputFiles("#documentFile", "public/logo.png");
    await s.click("dialog .primary");
    await s.waitForSelector("dialog", { state: "hidden" });
    await s.waitForSelector(".doc-file");
  }
  await uploadDoc("certificate");
  await uploadDoc("aadhaar");
  await s.waitForFunction(
    () => document.querySelector(".completion strong").innerText === "100%",
  );
  const docs = (await student("data")).documents;
  assert.equal(docs.length, 2);
  const url = base + "/document/" + docs[0].id;
  await student("backup", {}, 403);
  const maskedCard = docs.find((d) => d.kind === "aadhaar");
  await admin(
    "review",
    { id: maskedCard.id, version: maskedCard.updated, decision: "Approved" },
    400,
  );
  await admin("review", {
    id: maskedCard.id,
    version: maskedCard.updated,
    decision: "Approved",
    checkedMask: "yes",
  });
  await student(
    "purgeCard",
    { id: maskedCard.id, version: maskedCard.updated },
    403,
  );
  assert.deepEqual(
    await (await p.request.get(url)).body(),
    fs.readFileSync("public/logo.png"),
  );
  assert.equal((await s.request.get(url)).status(), 200);
  await student(
    "document",
    { kind: "aadhaar", id: docs[0].id, file: "bad" },
    400,
  );
  const other = await browser.newPage();
  const link = (await admin("invite", { id: 3 })).link;
  await request(other.request, "reset", {
    token: link.split("=")[1],
    password: credentials.password,
  });
  await request(other.request, "login", {
    phone: "9876543211",
    password: credentials.password,
  });
  assert.equal((await other.request.get(url)).status(), 404);
  await request(other.request, "removeDocument", { id: docs[0].id }, 400);
  assert.equal((await request(other.request, "data")).documents.length, 0);
  await other.close();
  await s.click('[data-act="deleteDoc"]');
  await s.click("dialog .primary");
  await s.waitForFunction(
    () => document.querySelector(".completion strong").innerText === "91%",
  );
  const card = docs.find((d) => d.kind === "aadhaar");
  const pdf = await s.pdf();
  await student("document", {
    id: card.id,
    kind: "aadhaar",
    masked: "yes",
    file: pdf.toString("base64"),
  });
  const replacement = await p.request.get(base + "/document/" + card.id);
  assert.equal(replacement.headers()["content-type"], "application/pdf");
  assert.deepEqual(await replacement.body(), pdf);
  await admin("purgeCard", {
    id: card.id,
    version: (await student("data")).documents.find((x) => x.id === card.id)
      .updated,
  });
  assert.equal(
    (await s.request.get(base + "/document/" + card.id)).status(),
    404,
  );
  await s.tap('.tabs [data-id="Exams"]');
  await s.click(".updates summary");
  assert.match(await s.innerText(".updates"), /First College/);
  assert.doesNotMatch(await s.innerText(".updates"), /Another University/);
  await s.tap('.tabs [data-id="Results"]');
  await s.click(".updates summary");
  assert.match(await s.innerText(".updates"), /Passed/);
  assert.equal(await s.locator("#list .record").count(), 0);
  await s.tap('.tabs [data-id="Dashboard"]');
  await s.click('[data-act="notices"]');
  await s.click("dialog[open] .detail");
  await s.click('dialog[open] [data-act="close"]');
  await s.click('.metric[data-scope="Outstanding"]');
  await s.waitForSelector(".detail");

  await s.tap('.tabs [data-id="Dashboard"]');
  const fee = {
    ...record,
    id: 2,
    kind: "Fees",
    title: "Exam fee",
    total: 500,
    paid: 500,
  };
  await admin("save", fee);
  await s.reload();
  await s.waitForSelector(".alert");
  assert.doesNotMatch(await s.innerText(".alert"), /Exam fee/);
  await admin("save", { ...details, certificate: "2026-01-01" });
  assert.equal((await student("data")).me.expired, 0);
  await admin("save", {
    ...record,
    id: 1,
    semester: "Semester 1",
    result: "Failed",
    marks: 15,
  });
  const sheet = await s.request.get(base + "/files/semester/1");
  await s.reload();
  await s.tap('.tabs [data-id="Results"]');
  await s.waitForSelector(".academic-chart details");
  assert.match(await s.innerText(".academic-chart"), /15%/);
  await s.click(".academic-chart button");
  await s.waitForSelector("dialog[open]");
  await s.click('dialog [data-act="close"]');
  assert.equal(sheet.status(), 200);
  assert.equal((await sheet.body()).subarray(0, 5).toString(), "%PDF-");
  await student("data");
  await admin("save", { ...fee, paid: 200 });
  await admin("save", { ...record, id: 1, result: "Passed", marks: 80 });
  await student("data");
  await admin("save", { ...details, certificate: "" });
  await admin("save", fee);
  await student("data");
  await admin("save", { ...details, certificate: "2026-01-01" });
  await student("data", {}, 401);
  await student("login", credentials, 400);
  assert.equal(
    (await admin("data")).students.find((x) => x.id === 2).expired,
    1,
  );
  await admin("delete", { kind: "Students", id: 2 });
  assert.equal((await admin("data")).records.length, 4);
  assert.equal((await admin("data")).documents.length, 0);
  await click('main nav [data-id="Results"]');
  await p.waitForSelector(".updates");
  await width();
  assert.deepEqual(errors, []);
  console.log(
    "PASS mobile UI, roles, reset, isolation, notices, expiry, cascade",
  );
}
run()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    child.kill();
    if (browser) await browser.close();
    if (fs.existsSync(boot)) fs.unlinkSync(boot);
  });
