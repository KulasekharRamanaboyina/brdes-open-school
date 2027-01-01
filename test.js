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
  for (const options of [
    { viewport: { width: 1280, height: 800 } },
    { viewport: { width: 360, height: 800 } },
    { viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" },
    { viewport: { width: 360, height: 800 }, reducedMotion: "reduce" },
  ]) {
    const preview = await browser.newPage(options);
    let release;
    const pending = new Promise(resolve => { release = resolve; });
    await preview.route("**/api/data", async route => {
      await pending;
      await route.continue();
    });
    await preview.goto(base);
    await preview.waitForTimeout(1700);
    assert.ok(await preview.isVisible("#school-intro"));
    if (options.reducedMotion)
      assert.equal(await preview.evaluate(() => document.querySelector("#school-intro").getAnimations({ subtree: true }).length), 0);
    release();
    await preview.waitForSelector("#school-intro", { state: "detached", timeout: 4000 });
    assert.ok(await preview.isVisible('[name="phone"]'));
    await preview.close();
  }
  await fill("phone", phone);
  await fill("password", password);
  await width();
  await click(".primary");
  await p.waitForSelector(".stats");
  await width();
  assert.equal(await p.locator(".tabs button").count(), 6);
  assert.equal(await p.locator("nav [data-act=password], nav [data-act=logout]").count(), 0);
  await click('[data-act="account"]');
  assert.equal(await p.locator("dialog [data-act=password], dialog [data-act=logout]").count(), 2);
  await click('dialog [data-act="close"]');
  assert.equal(await p.locator('.tabs svg[fill="currentColor"]').count(), 6);
  assert(
    await p
      .locator(".tabs button")
      .evaluateAll((buttons) =>
        buttons.every((b) => b.offsetWidth >= 44 && b.offsetHeight >= 44),
      ),
  );
  await click('[data-act="account"]');
  await click('dialog[open] [data-act="dataset"]');
  await width();
  assert.equal(await p.innerText(".metric strong"), "36");
  assert.equal(await p.innerText(".hero p"), "All dates");
  const firstDay = await p.evaluate(
    () => state.students.map((x) => x.admitted).sort()[0],
  );
  for (const preset of ["month", "year"]) {
    await click('[data-act="periodPreset"][data-id="' + preset + '"]');
    assert.deepEqual(
      await p.locator('.presets [aria-pressed="true"]').evaluateAll((list) => list.map((x) => x.dataset.id)),
      [preset],
    );
  }
  await click('[data-act="resetPeriod"]');
  await width();
  await click(".period summary");
  await width();
  await fill("fromDate", "");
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
  assert.equal(await p.locator("#universityFilter,#collegeFilter").count(), 0);
  assert.equal(await p.innerText('.metric[data-scope="Deletable"] strong'), "6");
  assert.equal(await p.locator(".analysis").count(), 4);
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
  await click('[data-act="account"]');
  await click('dialog[open] [data-act="dataset"]');
  await p.waitForSelector(".hero h2:has-text('Admissions overview')");
  assert.equal(await p.innerText(".metric strong"), "0");
  assert.deepEqual(await p.locator(".tabs button span").allTextContents(),
    ["Dashboard","Staff","PRO","Students","Fee Payments","Announcements"]);
  await p.hover('.tabs [data-id="Staff"]');
  assert.equal(
    await p
      .locator("nav")
      .evaluate((nav) => nav.getAnimations({ subtree: true }).length),
    0,
  );
  await p.focus('.tabs [data-id="Dashboard"]');
  await p.keyboard.press("ArrowRight");
  await p.keyboard.press("Enter");
  await p.waitForSelector('.tabs [data-id="Staff"][aria-current="page"]');
  for (const tab of ["Staff", "PRO", "Students", "Fees", "Announcements", "Institutions", "Permissions"]) {
    if (["Institutions", "Permissions"].includes(tab)) {
      await click('[data-act="account"]');
      await click('.admin-tools [data-id="' + tab + '"]');
      await p.waitForSelector("dialog", { state: "hidden" });
      assert.equal(await p.locator('.tabs [aria-current="page"]').count(), 0);
    } else await click('.tabs [data-id="' + tab + '"]');
    assert.equal(
      await p.locator(".source,.institutions,.toolstrip").count(),
      0,
    );
  }
  await click('.tabs [data-id="Dashboard"]');
  assert.equal(await p.locator(".source,.institutions,.toolstrip").count(), 0);
  await click('[data-act="account"]');
  await click('.admin-tools [data-id="Institutions"]');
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
  assert.equal(await p.locator("#placementCollege").count(), 0);
  await fill("targetUniversity", "Test University");
  await fill("targetCollege", "First College");
  async function upload() {
    await p.setInputFiles("#picture", "public/logo.png");
    await p.waitForSelector('.preview img[alt="Photo preview"]');
    await width();
  }
  await upload();
  await fill("name", "Asha Reddy");
  await fill("fatherName", "Ravi Reddy");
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
  assert.equal(await p.inputValue("[name=fatherName]"), "Ravi Reddy");
  assert.equal(await p.inputValue("[name=targetCollege]"), "First College");
  assert.equal(await p.inputValue("[name=admissionNumber]"), "00123/A");
  assert.equal(await p.inputValue("[name=batch]"), "2025–2028");
  assert.equal(await p.inputValue("[name=studyGroup]"), "MPC");
  assert.equal(await p.inputValue("[name=targetUniversity]"), "Test University");
  await click('dialog[open] [data-act="close"]');
  await p.setViewportSize({ width: 1280, height: 800 });
  await click('main nav [data-id="Dashboard"]');
  await click('[data-act="account"]');
  await click('dialog[open] [data-act="dataset"]');
  await width();
  await checkHover(p, ".detail");
  await checkHover(p, ".metric");
  await click('[data-scope="Certified"]');
  assert.equal(await p.locator(".detail").count(), 8);
  await click('.tabs [data-id="Dashboard"]');
  await click('[data-act="account"]');
  await click('dialog[open] [data-act="dataset"]');
  await p.waitForSelector(".hero h2:has-text('Admissions overview')");
  await click('.metric[data-scope="Outstanding"]');
  await click('.filter-chips [data-scope=""]');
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
  await admin("save", record, 400);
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
  await admin("save", {...record, kind:"Dates"}, 400);
  const d = await student("data");
  assert.equal(d.me.college, "First College");
  assert.equal(d.me.university, "Test University");
  assert(!d.colleges);
  assert.deepEqual(d.records.map(x => x.kind), ["Fees"]);
  assert.equal(d.students.length, 1);
  assert.equal(d.me.balance, 40000);
  await student("announce", { collegeId: 1, title: "Test", body: "Test" }, 403);
  await admin("announce", { collegeId: 2, title: "Other", body: "Private" });
  await p.reload();
  await p.click('.tabs [data-id="Announcements"]');
  assert.doesNotMatch(await p.innerText(".content"), /SMS|WhatsApp/);
  await p.click('[data-act="compose"]');
  await p.selectOption("#announce [name=collegeId]", "1");
  await p.fill("#announce [name=title]", "Orientation");
  await p.fill("#announce [name=body]", "Meet on campus");
  const png = fs.readFileSync("public/logo.png");
  const timetable = Buffer.from("%PDF-1.4\nTimetable\n%%EOF");
  await p.setInputFiles("#announcementFiles", [
    { name: "campus map.png", mimeType: "image/png", buffer: png },
    { name: "timetable.pdf", mimeType: "application/pdf", buffer: timetable },
  ]);
  await width();
  if (process.env.SHOT) await p.locator("dialog").screenshot({ path: process.env.SHOT + "-form.png" });
  await p.click("#announce .primary");
  await p.waitForSelector('main .people-list li:has-text("Orientation")');
  assert.equal(await p.locator("main .attachments a").count(), 2);
  await width();
  const post = { collegeId: 1, title: "Bad", body: "Bad" };
  const plain = { name: "page.html", file: Buffer.from("<script>alert(1)</script> not allowed").toString("base64") };
  const small = { name: "a.pdf", file: timetable.toString("base64") };
  const big = { name: "big.pdf", file: Buffer.concat([Buffer.from("%PDF-"), Buffer.alloc(3e6), Buffer.from("%%EOF")]).toString("base64") };
  for (const files of [[plain], Array(6).fill(small), [big, big], "x"])
    await admin("announce", { ...post, files }, 400);
  await admin("announce", { collegeId: 2, title: "Elsewhere", body: "Private", files: [small] });
  const attached = (await student("inbox")).attachments;
  assert.deepEqual(attached.map((f) => f.name), ["campus map.png", "timetable.pdf"]);
  const fileUrl = (id) => base + "/files/announcement/" + id;
  const opened = await s.request.get(fileUrl(attached[0].id));
  assert.equal(opened.headers()["content-type"], "image/png");
  assert((await opened.body()).equals(png));
  assert((await (await s.request.get(fileUrl(attached[1].id))).body()).equals(timetable));
  assert.equal((await s.request.get(fileUrl(attached[1].id + 1))).status(), 404);
  assert.equal((await p.request.get(fileUrl(attached[1].id + 1))).status(), 200);
  assert.equal((await fetch(fileUrl(attached[0].id))).status, 401);
  await click('.tabs [data-id="Dashboard"]');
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
  assert.match(await s.locator(".alert div span").textContent(), /^Orientation · Meet on campus/);
  assert.equal(await s.locator('.tabs [data-id="Announcements"]').count(), 0);
  await s.tap(".bell");
  await s.tap('[data-act="readOne"]');
  await s.waitForSelector("dialog .notice:not(.unread)");
  assert.equal(await s.locator("dialog .attachments a").count(), 2);
  await s.waitForFunction(() => document.querySelector("dialog .attachments img").naturalWidth > 0);
  if (process.env.SHOT) await s.locator("dialog").screenshot({ path: process.env.SHOT + "-inbox.png" });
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
  const profileField = (label) =>
    s.locator(".field").filter({ hasText: label }).locator("b").innerText();
  assert.equal(await profileField("Admission year"), details.admitted.slice(0, 4));
  assert.doesNotMatch(await s.innerText("main"), /Exam result/);
  for (const value of ["Ravi Reddy", "Mobile number", "First College", "Test University", "Fee balance", "00123/A", "2025–2028", "MPC"])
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
  assert.deepEqual(await s.locator(".tabs button span").allTextContents(), ["Dashboard","Fee details","My profile"]);
  await s.tap('.tabs [data-id="Dashboard"]');
  await s.click('[data-act="notices"]');
  await s.click("dialog[open] .detail");
  await s.click('dialog[open] [data-act="close"]');
  await s.click('.metric[data-scope="Outstanding"]');
  await s.waitForSelector(".detail");

  await s.tap('.tabs [data-id="Dashboard"]');
  const fee = {
    ...record,
    id: 1,
    kind: "Fees",
    title: "Exam fee",
    total: 500,
    paid: 500,
  };
  await admin("save", fee);
  await s.reload();
  await s.waitForSelector(".stats");
  assert.doesNotMatch(await s.innerText("main"), /Exam fee/);
  assert.notEqual((await s.request.get(base + "/files/semester/1")).status(), 200);
  await admin("save", { ...fee, paid: 200 });
  await admin("save", { ...details, certificate: "2026-01-01" });
  assert.equal((await student("data")).me.deletable, 0);
  await student("data");
  await admin("save", { ...details, certificate: "" });
  await admin("save", fee);
  await student("data");
  // Passing with cleared fees never locks or removes the account by itself.
  await admin("save", { ...details, certificate: "2026-01-01" });
  assert.equal((await student("data")).me.deletable, 0);
  await admin("save", { ...details, certificate: "2026-01-01", examsPassed: "1" });
  assert.equal((await student("data")).me.deletable, 1);
  await student("login", credentials);
  await student("delete", { kind: "Students", id: 2 }, 403);
  await admin("delete", { kind: "Students", id: 2 });
  assert.equal((await admin("data")).records.length, 0);
  assert.equal((await admin("data")).documents.length, 0);
  await click('main nav [data-id="Dashboard"]');
  assert.doesNotMatch(await p.innerText("main"), /Exam timetable|Important dates|Results/i);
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
