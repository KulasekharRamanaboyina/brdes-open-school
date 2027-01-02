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
  const openTool = async (name) => {
    await click("account");
    await p.click('.admin-tools [data-id="' + name + '"]');
  };
  const submit = () => p.click("dialog .primary");
  const width = async () =>
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  await p.waitForSelector(".hero");
  assert.equal(await p.locator("main .toolstrip, main .source, main [data-act=dataset]").count(), 0);
  await click("account");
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
  await post("retake", {id:1}, 400);
  await post("save", {kind:"Exams",student:2,title:"English",date:"2025-06-01"},400);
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
    id: 1,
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
  assert.equal(exported.getWorksheet("Exams"), undefined);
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
    if (act === "institution") await openTool("Institutions");
    else await click("account");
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
  // Team accounts use the same one-time setup flow as students.
  async function member(role, phone, managerId, creator = p) {
    const { link } = await post("teamMember", { role, phone, managerId, name: role + phone }, 200, creator);
    const ctx = await browser.newPage({ viewport: { width: 360, height: 800 } });
    const password = "TeamTesting456!";
    await post("reset", { token: link.split("=")[1], password }, 200, ctx);
    await post("login", { phone, password }, 200, ctx);
    const { me } = await post("data", {}, 200, ctx);
    assert.equal(me.role, role);
    return { ctx, id: me.id };
  }
  const staff = await member("staff", "9812000001");
  const pro = await member("pro", "9812000002", staff.id, staff.ctx);
  const other = await member("staff", "9812000003");
  const outsider = await member("pro", "9812000004", other.id);
  const admission = { kind:"Students", collegeId:1, name:"Team student", phone:"9812000005", course:"BA", managerId:outsider.id };
  await post("teamMember", {role:"staff",name:"Invalid"}, 403, staff.ctx);
  await post("teamMember", {role:"pro",name:"Invalid",managerId:other.id}, 403, staff.ctx);
  const direct = await member("pro","9812000006");
  await post("save", {...admission, phone:"9812000007",managerId:undefined});
  const overview = await post("data");
  assert.equal(overview.team.find(m => m.id === direct.id).managerId, overview.me.id);
  assert.equal(overview.students.find(m => m.phone === "9812000007").managerId, overview.me.id);
  await post("save", admission, 403, staff.ctx);
  await post("save", admission, 200, pro.ctx);
  const assigned = await post("data", {}, 200, staff.ctx);
  assert.deepEqual(assigned.team.map(x => x.id), [pro.id]);
  assert.deepEqual(assigned.students.map(x => x.managerId), [pro.id]);
  for (const account of [other, outsider]) {
    assert.deepEqual((await post("data", {}, 200, account.ctx)).students, []);
  }
  await post("save", {...admission, id:assigned.students[0].id}, 403, outsider.ctx);
  await post("teamMember", {}, 403, pro.ctx);
  // Moving a PRO moves access to that PRO's students with them.
  await post("assignPro", {id:pro.id,managerId:other.id}, 403, staff.ctx);
  await post("assignPro", {id:pro.id,managerId:outsider.id}, 400);
  await post("assignPro", {id:staff.id,managerId:other.id}, 400);
  await p.reload();
  await p.waitForFunction(() => typeof state !== "undefined" && state?.me);
  await p.evaluate(() => { page = "PRO"; render(); });
  await p.locator(`[data-act="assignPro"][data-id="${pro.id}"]`).first().click();
  await p.locator('dialog[open] select[name="managerId"]').selectOption(String(other.id));
  await p.locator('dialog[open] form button.primary, dialog[open] form button[type="submit"]').first().click();
  await p.waitForFunction(([id, to]) => state.team.find(m => m.id === id).managerId === to, [pro.id, other.id]);
  assert.deepEqual((await post("data", {}, 200, staff.ctx)).students, []);
  assert.equal((await post("data", {}, 200, other.ctx)).students.length, 1);
  await post("assignPro", {id:pro.id,managerId:staff.id});
  assert.equal((await post("data", {}, 200, staff.ctx)).students.length, 1);
  async function checkDirectory(ctx, expected) {
    await ctx.goto(base);
    await ctx.waitForSelector(".hero");
    const seen = {};
    const pages = await ctx.evaluate(() => !admin) ? Object.keys(expected) : [null];
    for (const name of pages) {
      if (name) await ctx.click('.tabs [data-id="' + name.replace("PROs", "PRO") + '"]', {timeout:5000});
      Object.assign(seen, await ctx.locator(".directory ul").evaluateAll(lists =>
        Object.fromEntries(lists.map(list => [list.getAttribute("aria-label"), list.children.length]))));
    }
    assert.deepEqual(seen, expected);
    assert(await ctx.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  await checkDirectory(staff.ctx, {PROs:1, Students:1});
  await staff.ctx.click('[data-act="admit"]');
  const assignment = staff.ctx.locator('#save select[name="managerId"]');
  assert.equal(await assignment.locator("option").count(), 2);
  await assignment.selectOption(String(pro.id));
  await staff.ctx.fill('#save [name="name"]', "Staff admission");
  await staff.ctx.fill('#save [name="phone"]', "9812000008");
  await staff.ctx.selectOption('#save [name="collegeId"]', "1");
  await staff.ctx.fill('#save [name="course"]', "BA");
  await staff.ctx.click("#save .primary");
  await staff.ctx.waitForSelector("dialog input[readonly]", {timeout:5000});
  await checkDirectory(pro.ctx, {Students:2});
  assert.match(await pro.ctx.locator(".directory").innerText(), /Staff admission/);
  await checkDirectory(outsider.ctx, {Students:0});
  await pro.ctx.click('[data-act="admit"]', {timeout:5000});
  assert.equal(await pro.ctx.locator("#save select option").count() >= 2, true);
  await checkDirectory(p, {Staff:2, PROs:3, Students:overview.students.length + 2});
  await p.fill(".directory input", "9812000006");
  assert.equal(await p.locator(".directory li:visible").count(), 1);
  await p.fill(".directory input", "");
  assert.equal(await p.locator('[data-act="team"], .toolstrip [data-id="Students"]').count(), 0);
  await p.click('.tabs [data-id="Students"]');
  await click("team");
  await p.waitForSelector(".team-card");
  await width();
  await p.click('dialog .team-actions [data-act="member"]:nth-child(2)');
  const staffChoice = p.locator('#teamMember select[name="managerId"]');
  assert.equal(await staffChoice.locator("option").count(), 3);
  await staffChoice.selectOption(String(staff.id));
  await click("close");
  await click("team");
  await p.click('dialog [data-act="admit"]');
  const proChoice = p.locator('#save select[name="managerId"]');
  assert.equal(await proChoice.locator("option").count(), 4);
  await proChoice.selectOption(String(pro.id));
  await click("close");
  for (const [tab, count] of [["Staff", 2], ["PRO", 3]]) {
    await p.click('.tabs [data-id="' + tab + '"]');
    assert.equal(await p.locator(".content .people-list > li").count(), count);
    await width();
  }
  await p.click('.content [data-act="member"]');
  assert.equal(await staffChoice.locator("option").count(), 3);
  await click("close");
  await openTool("Institutions");
  assert.match(await p.innerText(".content"), /Central College/);
  await p.click('.tabs [data-id="Announcements"]');
  await click("compose");
  await p.waitForSelector("#announce");
  await width();
  await click("close");
  await openTool("Permissions");
  await width();
  await post("permissions", {role:"admin",settings:{}}, 400);
  await post("permissions", {role:"staff",settings:{}}, 403, staff.ctx);
  for (const role of ["staff","pro","student"]) {
    const form = p.locator("#permissions-" + role);
    assert.equal(await form.locator("input:checked").count(), 1);
    await form.locator('input[value=""]').check();
    const saved = p.waitForResponse(r => r.url().endsWith("/api/permissions"));
    await form.locator("button").click();
    assert.equal((await saved).status(), 200);
    await p.waitForFunction(role => Object.values(state.permissions[role]).every(v => !v),role);
  }
  for (const account of [staff,pro]) {
    assert.deepEqual((await post("data",{},200,account.ctx)).students,[]);
    await post("save",{...admission,managerId:pro.id},403,account.ctx);
  }
  await post("teamMember",{role:"pro"},403,staff.ctx);
  await post("personal",{},403,student);
  await post("removeDocument",{},403,student);
  await post("permissions",{role:"pro",settings:{createStudent:true,viewStudents:true}});
  assert.equal((await post("data",{},200,pro.ctx)).students.length,2);
  // Results: manual entry and institution import, limited to each account's students.
  await post("permissions",{role:"staff",settings:{createPro:true,viewStudents:true,createStudent:true}});
  const mine = (await post("data",{},200,pro.ctx)).students;
  const [first, second] = mine;
  const entry = {student:first.id,examination:"Semester 1",subject:"English",marks:"15",maximum:"100",result:"Failed"};
  await post("saveResult",entry,200,pro.ctx);
  await post("saveResult",{...entry,marks:"101"},400,pro.ctx);
  await post("saveResult",{...entry,result:"Maybe"},400,pro.ctx);
  await post("saveResult",entry,400,outsider.ctx);
  await post("saveResult",entry,400,other.ctx);
  await post("saveResult",entry,403,student);
  await post("results",{id:first.id},403,student);
  const listed = async (id, ctx = p) => (await post("results",{id},200,ctx)).results;
  await post("results",{id:first.id},400,outsider.ctx);
  assert.equal((await listed(first.id,staff.ctx))[0].result,"Failed");
  await post("deleteResult",{id:(await listed(first.id))[0].id},400,outsider.ctx);
  const everyone = (await post("data")).students;
  const phoneOf = id => everyone.find(s => s.id === id).phone;
  const foreign = everyone.find(s => !mine.some(m => m.id === s.id));
  const sheet = await pro.ctx.request.get(base + "/files/results/1");
  const resultBook = new Excel.Workbook();
  await resultBook.xlsx.load(await sheet.body());
  assert.equal(resultBook.worksheets[0].rowCount, 1 + mine.length);
  assert.equal((await student.request.get(base + "/files/results/1")).status(), 403);
  const csvOf = rows => ({collegeId:1,format:"csv",file:Buffer.from(["phone,examination,subject,marks,maximum,result",...rows].join("\n")).toString("base64")});
  const good = [phoneOf(first.id)+",semester 1,ENGLISH,60,100,pass", phoneOf(second.id)+",Semester 1,English,,,Passed", foreign.phone+",Semester 1,English,,,Failed", phoneOf(second.id)+",,,,,"];
  const bad = await post("importResults",csvOf([...good,phoneOf(first.id)+",Semester 1,Maths,5,,Passed"]),200,pro.ctx);
  assert.deepEqual(bad.errors.length, 1);
  assert.equal((await listed(second.id)).length, 0);
  assert.equal((await post("previewResults",csvOf([good[0],good[0]]),200,pro.ctx)).errors.length, 1);
  await pro.ctx.goto(base);
  await pro.ctx.waitForSelector("#school-intro", {state:"detached"});
  await pro.ctx.click('[data-act="resultImport"]');
  await pro.ctx.selectOption("#resultCollege","1");
  await pro.ctx.setInputFiles("#bulkFile",{name:"results.csv",mimeType:"text/csv",buffer:Buffer.from(csvOf(good).file,"base64")});
  if (process.env.SHOT) await pro.ctx.screenshot({path:process.env.SHOT.replace(".png","-import.png")});
  await pro.ctx.click("dialog .primary");
  await pro.ctx.waitForSelector("#importResults");
  assert.match(await pro.ctx.innerText("dialog"), /2 results for 2 students[\s\S]*1 not in your student list/);
  await pro.ctx.click("dialog .primary");
  await pro.ctx.waitForSelector("dialog", {state:"hidden"});
  // Matching ignores case, so the import replaced the manual entry.
  assert.deepEqual((await listed(first.id)).map(x => [x.marks,x.result]), [[60,"Passed"]]);
  assert.deepEqual(await listed(foreign.id), []);
  await staff.ctx.goto(base);
  await staff.ctx.waitForSelector("#school-intro", {state:"detached"});
  assert.deepEqual(await staff.ctx.locator(".tabs button span").allTextContents(), ["Dashboard","PRO","Students","Fee details","Results"]);
  for (const name of ["Dashboard","PRO","Students","Fees","Results"]) {
    await staff.ctx.click('.tabs [data-id="' + name + '"]');
    assert(await staff.ctx.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  await staff.ctx.click('[data-act="results"][data-id="' + first.id + '"]');
  await staff.ctx.click('dialog [data-act="addResult"]');
  await staff.ctx.fill("[name=examination]","Semester 1");
  await staff.ctx.fill("[name=subject]","History");
  await staff.ctx.click("dialog .primary");
  await staff.ctx.waitForSelector('.result-row:has-text("History")');
  assert.equal(await staff.ctx.locator(".result-row").count(), 2);
  assert(await staff.ctx.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  if (process.env.SHOT) await staff.ctx.screenshot({path:process.env.SHOT.replace(".png","-results.png")});
  await post("permissions",{role:"pro",settings:{createStudent:false,viewStudents:true}});
  await post("saveResult",entry,403,pro.ctx);
  assert.equal((await listed(first.id,pro.ctx)).length, 2);
  await post("permissions",{role:"pro",settings:{createStudent:true,viewStudents:true}});
  // A PRO can delete only their own students who passed everything and owe nothing.
  const own = (await post("data",{},200,pro.ctx)).students;
  const target = own.find(s => s.name === "Team student");
  const remove = (status, ctx = pro.ctx, id = target.id) => post("delete",{kind:"Students",id},status,ctx);
  const full = (await post("data")).students.find(s => s.id === target.id);
  const pass = examsPassed => post("save",{...full,kind:"Students",certificate:"",examsPassed});
  assert.equal(target.deletable, 0);
  await remove(400);
  await pro.ctx.goto(base);
  await pro.ctx.waitForSelector(".hero");
  await pro.ctx.click('.tabs [data-id="Students"]');
  assert.equal(await pro.ctx.locator('[data-act="delete"]').count(), 0);
  // Access links: own people only, and never for an account already in use.
  await post("invite",{id:target.id},200,pro.ctx);
  await post("invite",{id:target.id},200,staff.ctx);
  await post("invite",{id:target.id},403,outsider.ctx);
  await post("invite",{id:pro.id},400,staff.ctx);
  await post("invite",{id:pro.id},403,other.ctx);
  await post("invite",{id:staff.id},403,pro.ctx);
  await post("invite",{id:1},403,staff.ctx);
  await post("save",{kind:"Fees",student:target.id,title:"Tuition",date:"2026-01-01",total:100,paid:0,method:"Cash"});
  await pass("1");
  await remove(400);
  const due = (await post("data")).records.find(x => x.student === target.id);
  for (const [ctx, count] of [[pro.ctx,1],[staff.ctx,1],[outsider.ctx,0],[other.ctx,0]])
    assert.equal((await post("data",{},200,ctx)).records.length, count);
  await post("save",{kind:"Fees",student:target.id,title:"No",date:"2026-01-01",total:1,paid:0},403,pro.ctx);
  await pro.ctx.reload();
  await pro.ctx.waitForSelector(".hero");
  await pro.ctx.click('.metric[data-id="Fees"]');
  assert.equal(await pro.ctx.locator('ul[aria-label="Fees"] li').count(), 1);
  await pro.ctx.click('[data-act="studentCard"]');
  assert.match(await pro.ctx.innerText("dialog"), /Team student[\s\S]*Fees due/);
  await pro.ctx.click('dialog [data-act="close"]');
  await post("delete",{kind:"Fees",id:due.id});
  await pass("0");
  await remove(400);
  await pass("1");
  await post("saveResult",{...entry,student:target.id,subject:"Science"},200,pro.ctx);
  await remove(400);
  await post("saveResult",{...entry,student:target.id,subject:"Science",marks:"70",result:"Passed"},200,pro.ctx);
  for (const ctx of [outsider.ctx, staff.ctx, student]) await remove(403,ctx);
  await post("permissions",{role:"pro",settings:{createStudent:false,viewStudents:true}});
  await remove(403);
  await post("permissions",{role:"pro",settings:{createStudent:true,viewStudents:true}});
  await pro.ctx.reload();
  await pro.ctx.waitForSelector(".hero");
  await pro.ctx.click('.tabs [data-id="Students"]');
  // On phones a row's actions are in its slide-up menu.
  await pro.ctx.click('.people-list li:has([data-act="delete"]) [data-act="more"]');
  await pro.ctx.waitForSelector('dialog [data-act="delete"]');
  assert.equal(await pro.ctx.locator('.people-list [data-act="delete"]').count(), 1);
  await pro.ctx.waitForSelector("#school-intro", {state:"detached"});
  if (process.env.SHOT) await pro.ctx.screenshot({path:process.env.SHOT.replace(".png","-pro.png"),fullPage:true});
  await pro.ctx.click('dialog [data-act="delete"]');
  assert.match(await pro.ctx.innerText("dialog"), /Team student/);
  await pro.ctx.click("dialog .primary");
  await pro.ctx.waitForFunction(() => !state.students.some(s => s.name === "Team student"));
  assert.deepEqual((await post("data",{},200,pro.ctx)).students.map(s => s.name), ["Staff admission"]);
  // Fee collection: oldest fee first, one receipt, sent to the student's notifications.
  const payer = (await post("data",{},200,pro.ctx)).students[0];
  const fee = (title, date, total) => post("save",{kind:"Fees",student:payer.id,title,date,total,paid:0});
  const collect = (extra, status = 200, ctx = pro.ctx) =>
    post("collect",{student:payer.id,request:crypto.randomUUID(),paidOn:"2026-01-05",amount:"100",method:"Cash",...extra},status,ctx);
  await collect({}, 400);
  await fee("Second term","2026-02-01",500);
  await fee("First term","2026-01-01",300);
  const {link} = await post("invite",{id:payer.id},200,pro.ctx);
  const payerPage = await browser.newPage({viewport:{width:360,height:800}});
  payerPage.on("pageerror", e => errors.push(e.message));
  await post("reset",{token:link.split("=")[1],password:"PayerTesting789!"},200,payerPage);
  await post("login",{phone:"9812000008",password:"PayerTesting789!"},200,payerPage);
  for (const bad of [{amount:"0"},{amount:"-5"},{amount:"1.234"},{amount:"801"},{method:"UPI"},{method:""},{method:"Online"},{method:"Online",reference:"abc"},{method:"Online",file:Buffer.from("not a real document at all").toString("base64")},{paidOn:"2999-01-01"},{paidOn:""},{request:""}])
    await collect(bad, 400);
  await collect({}, 400, outsider.ctx);
  await collect({}, 400, other.ctx);
  await collect({}, 403, payerPage);
  await post("permissions",{role:"pro",settings:{createStudent:false,viewStudents:true}});
  await collect({}, 400);
  await post("permissions",{role:"pro",settings:{createStudent:true,viewStudents:true}});
  assert.equal((await post("data",{},200,payerPage)).payments.length, 0);
  // Through the form, 400 clears the first term and starts the second.
  await pro.ctx.goto(base);
  await pro.ctx.waitForSelector("#school-intro", {state:"detached"});
  await pro.ctx.click('.hero-actions [data-act="collect"]');
  assert.equal(await pro.ctx.isVisible("[name=reference]"), false);
  await pro.ctx.fill("#collect [name=payer]","nobody");
  assert.match(await pro.ctx.innerText("#payers"), /No matching student/);
  await pro.ctx.fill("#collect [name=payer]","#" + payer.id);
  await pro.ctx.click("#payers button");
  assert.match(await pro.ctx.innerText("#payers"), /₹800 due/);
  await pro.ctx.fill("#collect [name=paidOn]","2026-01-05");
  await pro.ctx.fill("#collect [name=amount]","400");
  await pro.ctx.selectOption("#collect [name=method]","Online");
  await pro.ctx.click("#collect .primary");
  await pro.ctx.waitForSelector("dialog .error");
  await pro.ctx.fill("#collect [name=reference]","4123 5678 9012");
  assert(await pro.ctx.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  if (process.env.SHOT) await pro.ctx.screenshot({path:process.env.SHOT.replace(".png","-collect.png")});
  await pro.ctx.click("#collect .primary");
  await pro.ctx.waitForSelector('dialog .file-link[href^="/files/receipt/"]');
  assert.match(await pro.ctx.innerText("dialog"), /₹400[\s\S]*sent to the student/);
  if (process.env.SHOT) await pro.ctx.screenshot({path:process.env.SHOT.replace(".png","-saved.png")});
  const paid = await post("data",{},200,payerPage);
  assert.deepEqual(paid.records.map(x => [x.title,x.paid]), [["First term",30000],["Second term",10000]]);
  const [number] = new Set(paid.payments.map(x => x.receipt));
  assert.deepEqual(paid.payments.map(x => [x.receipt,x.amount,x.method,x.reference]), [[number,10000,"Online","412356789012"],[number,30000,"Online","412356789012"]]);
  const sent = paid.notices.filter(n => n.receipt);
  assert.deepEqual(sent.map(n => [n.receipt,n.seen]), [[number,null]]);
  assert.match(sent[0].body, /INR 400\.00/);
  const open = async (path, ctx) => (await ctx.request.get(base + path)).status();
  for (const [ctx, status] of [[payerPage,200],[pro.ctx,200],[staff.ctx,200],[p,200],[outsider.ctx,404],[other.ctx,404],[student,404]])
    assert.equal(await open("/files/receipt/" + number, ctx), status);
  // The student finds the receipt in their notifications.
  await payerPage.goto(base);
  await payerPage.waitForSelector("#school-intro", {state:"detached"});
  await payerPage.click('[data-act="notices"]');
  await payerPage.waitForSelector('dialog .notice.unread .file-link[href="/files/receipt/' + number + '"]');
  assert(await payerPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  if (process.env.SHOT) await payerPage.screenshot({path:process.env.SHOT.replace(".png","-notice.png")});
  // A UTR works once. A proof file can replace it and stays private to the office.
  await collect({method:"Online",reference:"412356789012"}, 400);
  const again = {request:"same-request"};
  await collect(again);
  await collect(again, 400);
  const evidence = fs.readFileSync("public/logo.png");
  const proven = await collect({method:"Online",file:evidence.toString("base64")}, 200, staff.ctx);
  assert.deepEqual(await (await pro.ctx.request.get(base + "/files/proof/" + proven.receipt)).body(), evidence);
  for (const [ctx, status] of [[p,200],[staff.ctx,200],[outsider.ctx,404],[payerPage,404]])
    assert.equal(await open("/files/proof/" + proven.receipt, ctx), status);
  assert.equal((await post("data")).payments.find(x => x.receipt === proven.receipt).proof, 1);
  await pro.ctx.goto(base);
  await pro.ctx.waitForSelector("#school-intro", {state:"detached"});
  await pro.ctx.click('.tabs [data-id="Fees"]');
  assert(await pro.ctx.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  if (process.env.SHOT) await pro.ctx.screenshot({path:process.env.SHOT.replace(".png","-fees.png")});
  await pro.ctx.click('.list-bar [data-act="more"]');
  await pro.ctx.click('dialog [data-act="ledger"]');
  await pro.ctx.waitForSelector('dialog [href="/files/proof/' + proven.receipt + '"]');
  if (process.env.SHOT) fs.writeFileSync(process.env.SHOT.replace(".png","-receipt.pdf"), await (await payerPage.request.get(base + "/files/receipt/" + number)).body());
  // A PRO cannot mark examinations as passed.
  await post("save",{...admission,phone:"9812000010",managerId:undefined,examsPassed:"1"},200,pro.ctx);
  assert((await post("data",{},200,pro.ctx)).students.every(s => !s.deletable));
  // An older combination that matches no level must survive a save.
  await post("permissions",{role:"staff",settings:{createPro:true,viewStudents:false,createStudent:false}});
  await p.goto(base);
  await openTool("Permissions");
  const staffForm = p.locator("#permissions-staff");
  assert.match(await staffForm.locator("label:has(:checked)").innerText(), /Custom/);
  await width();
  if (process.env.SHOT) await p.screenshot({path:process.env.SHOT,fullPage:true});
  async function saveStaff() {
    const saved = p.waitForResponse(r => r.url().endsWith("/api/permissions"));
    await staffForm.locator("button").click();
    assert.equal((await saved).status(), 200);
    return (await post("data")).permissions.staff;
  }
  assert.deepEqual(await saveStaff(), {createPro:true,viewStudents:false,createStudent:false});
  await staffForm.locator('input[value="viewStudents"]').check();
  assert.deepEqual(await saveStaff(), {createPro:false,viewStudents:true,createStudent:false});
  // Staff and PRO home: no student access, then password and sign out from the profile button.
  pro.ctx.on("pageerror", e => errors.push(e.message));
  await post("permissions",{role:"pro",settings:{createStudent:false,viewStudents:false}});
  await pro.ctx.goto(base);
  await pro.ctx.waitForSelector("#school-intro", {state:"detached"});
  assert.equal(await pro.ctx.locator(".hero-actions, .metric, .directory").count(), 0);
  assert.match(await pro.ctx.innerText(".content"), /access is disabled/);
  assert.equal(await pro.ctx.locator(".tabs button").count(), 1);
  assert.deepEqual((await post("data",{},200,pro.ctx)).records, []);
  await pro.ctx.click('[data-act="account"]');
  assert.equal(await pro.ctx.locator("dialog .admin-tools").count(), 0);
  await pro.ctx.click('dialog [data-act="password"]');
  await pro.ctx.waitForSelector('dialog [name="current"]');
  await pro.ctx.click('dialog [data-act="close"]');
  await pro.ctx.click('[data-act="account"]');
  await pro.ctx.click('dialog [data-act="logout"]');
  await pro.ctx.waitForSelector('[name="phone"]');
  assert.deepEqual(errors, []);
  console.log(
    "PASS institutions, CSV/XLSX, lifecycle, restricted records, payments, receipts, exports, reviews, logs",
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
