async function launch(cloud = null) {
const express = require("express"),
  crypto = require("node:crypto"),
  fs = require("fs"),
  mail = require("nodemailer");
process.umask(0o077);
fs.mkdirSync("private", { recursive: true, mode: 0o700 });
const env = process.env,
  app = express(),
  db = new (require("node:sqlite").DatabaseSync)(env.DB || "private/school.db");
const run = (sql, ...a) => db.prepare(sql).run(...a),
  all = (sql, ...a) => db.prepare(sql).all(...a),
  one = (sql, ...a) => db.prepare(sql).get(...a);
const token = () => crypto.randomBytes(24).toString("hex"),
  digest = (s) => crypto.createHash("sha256").update(s).digest("hex");
function hash(s, salt = token()) {
  return salt + ":" + crypto.scryptSync(s, salt, 64).toString("hex");
}
db.exec(`
PRAGMA foreign_keys=ON;
PRAGMA secure_delete=ON;
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY AUTOINCREMENT,email TEXT UNIQUE COLLATE NOCASE,name TEXT,role TEXT,password TEXT,course TEXT,phone TEXT,dob TEXT,address TEXT,certificate TEXT);
CREATE TABLE IF NOT EXISTS documents(id INTEGER PRIMARY KEY AUTOINCREMENT,student INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,kind TEXT NOT NULL,label TEXT NOT NULL,mime TEXT NOT NULL,updated INTEGER NOT NULL,body BLOB NOT NULL);
CREATE INDEX IF NOT EXISTS document_owner ON documents(student);
CREATE UNIQUE INDEX IF NOT EXISTS one_aadhaar ON documents(student) WHERE kind='aadhaar';
CREATE TABLE IF NOT EXISTS photos(user INTEGER PRIMARY KEY REFERENCES users ON DELETE CASCADE,version TEXT NOT NULL,image BLOB NOT NULL);
CREATE TABLE IF NOT EXISTS records(id INTEGER PRIMARY KEY AUTOINCREMENT,student INTEGER REFERENCES users ON DELETE CASCADE,kind TEXT,title TEXT,date TEXT,details TEXT,total INTEGER,paid INTEGER,time TEXT,result TEXT,marks INTEGER,maximum INTEGER);
CREATE TABLE IF NOT EXISTS results(id INTEGER PRIMARY KEY AUTOINCREMENT,student INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,examination TEXT NOT NULL COLLATE NOCASE,subject TEXT NOT NULL COLLATE NOCASE,marks REAL,maximum REAL,result TEXT NOT NULL,updated INTEGER,actor INTEGER,UNIQUE(student,examination,subject));
CREATE TABLE IF NOT EXISTS sessions(key TEXT PRIMARY KEY,user INTEGER REFERENCES users ON DELETE CASCADE,until INTEGER);
CREATE TABLE IF NOT EXISTS resets(key TEXT PRIMARY KEY,user INTEGER UNIQUE REFERENCES users ON DELETE CASCADE,until INTEGER);
CREATE TABLE IF NOT EXISTS colleges(id INTEGER PRIMARY KEY, university TEXT NOT NULL COLLATE NOCASE,college TEXT NOT NULL COLLATE NOCASE, UNIQUE(university,college));
CREATE TABLE IF NOT EXISTS role_permissions(role TEXT PRIMARY KEY, settings TEXT NOT NULL);
BEGIN IMMEDIATE;
`);
for (const table of ["users", "records"]) {
  if (
    !all("PRAGMA table_info(" + table + ")").some((c) => c.name === "collegeId")
  )
    db.exec(
      "ALTER TABLE " +
        table +
        " ADD COLUMN collegeId INTEGER REFERENCES colleges(id)",
    );
}
const userColumns = new Set(all("PRAGMA table_info(users)").map((c) => c.name));
for (const column of ["admissionNumber", "batch", "studyGroup", "fatherName"]) {
  if (!userColumns.has(column))
    db.exec("ALTER TABLE users ADD COLUMN " + column + " TEXT");
}
if (!userColumns.has("managerId"))
  db.exec("ALTER TABLE users ADD COLUMN managerId INTEGER REFERENCES users(id)");
if (!userColumns.has("examsPassed"))
  db.exec("ALTER TABLE users ADD COLUMN examsPassed INTEGER NOT NULL DEFAULT 0");
db.exec("CREATE INDEX IF NOT EXISTS users_manager ON users(managerId)");
const { install, today, validDate } = require("./operations");
const ops = install({ db, run, all, one, check, mobile });
const results = require("./results")({ db, one, all, run, check, ops });
const services = require("./services")({
  db,
  one,
  all,
  run,
  check,
  ops,
  sealDocument,
});
db.exec(`
UPDATE users SET name='Admissions Coordinator' WHERE role='admin' AND name='School Admin';
DROP VIEW IF EXISTS profiles;
CREATE VIEW profiles AS SELECT (SELECT version FROM photos WHERE user=u.id) photoVersion,id,managerId,name,email,role,life,admitted,course,admissionNumber,batch,studyGroup,fatherName,phone,dob,address,certificate,examsPassed,collegeId,
(SELECT university FROM colleges WHERE id=u.collegeId) university,
(SELECT college FROM colleges WHERE id=u.collegeId) college,
(coalesce((SELECT sum(total-paid) FROM records WHERE student=u.id AND kind='Fees'),0)) AS balance,
(role='student' AND examsPassed=1
AND NOT EXISTS(SELECT 1 FROM results WHERE student=u.id AND result<>'Passed')
AND NOT EXISTS(SELECT 1 FROM records WHERE student=u.id AND kind='Fees' AND total>paid)) AS deletable FROM users u;
COMMIT;
`);
function mobile(value) {
  const digits = String(value ?? "")
    .replace(/[\s()-]/g, "")
    .replace(/^(?:\+91|91|0)(?=\d{10}$)/, "");
  check(
    /^[6-9]\d{9}$/.test(digits),
    "Enter a valid 10-digit Indian mobile number.",
  );
  return digits;
}
const permissionKeys = {
  staff: ["createPro", "viewStudents", "createStudent"],
  pro: ["viewStudents", "createStudent"],
  student: ["editPersonal", "manageDocuments"],
};
function rolePermissions(role) {
  const row = one("SELECT settings FROM role_permissions WHERE role=?", role);
  const saved = row ? JSON.parse(row.settings) : {};
  return Object.fromEntries(permissionKeys[role].map(key => [key, saved[key] ?? true]));
}
function canEditResults(user) {
  if (user.role === "admin") return true;
  if (!["staff", "pro"].includes(user.role)) return false;
  const allowed = rolePermissions(user.role);
  return allowed.viewStudents && allowed.createStudent;
}
const boot = env.BOOT || "private/admin.txt";
const existing = one("SELECT * FROM users WHERE role='admin'");
if (!existing?.phone) {
  const phone = mobile(env.ADMIN_PHONE || "9000000000");
  if (existing) {
    run("UPDATE users SET phone=? WHERE id=?", phone, existing.id);
    if (fs.existsSync(boot))
      fs.writeFileSync(
        boot,
        fs.readFileSync(boot, "utf8").replace(/^[^\r\n]+/, phone),
      );
  } else {
    const pass = token().slice(0, 20);
    run(
      "INSERT INTO users(phone,email,name,role,password,certificate) VALUES(?,?,'Admissions Coordinator','admin',?,'')",
      phone,
      env.ADMIN_EMAIL || null,
      hash(pass),
    );
    fs.writeFileSync(boot, phone + "\n" + pass);
  }
}
db.exec("CREATE UNIQUE INDEX IF NOT EXISTS unique_phone ON users(phone)");
const origin =
  env.PUBLIC_URL?.replace(/\/$/, "") ||
  "http://localhost:" + (env.PORT || 3000);
if (env.NODE_ENV === "production") {
  if (!origin.startsWith("https://") || new URL(origin).origin !== origin)
    throw Error("Set PUBLIC_URL to the HTTPS site origin");
  app.set("trust proxy", 1);
}
const transport = env.RESEND_API_KEY && env.MAIL_FROM ? {
  async sendMail(message){
    const result=await fetch("https://api.resend.com/emails",{method:"POST",redirect:"error",headers:{Authorization:"Bearer "+env.RESEND_API_KEY,"Content-Type":"application/json"},body:JSON.stringify(message),signal:AbortSignal.timeout(10000)});
    if(!result.ok)throw Error("Mail rejected");
  }
} : env.SMTP_URL && mail.createTransport(env.SMTP_URL);
async function invite(u) {
  const t = token(),
    link = origin + "/#reset=" + t;
  run(
    "INSERT OR REPLACE INTO resets VALUES(?,?,?)",
    digest(t),
    u.id,
    Date.now() + 86400000,
  );
  if(cloud) await cloud.commit();
  if (transport && u.email)
    try {
      await transport.sendMail({
        from: env.MAIL_FROM,
        to: u.email,
        subject: "BRDES Open School access",
        text:
          "Sign in with " +
          u.phone +
          " after setting your password. This link works once for 24 hours.\n" +
          link,
      });
      return { sent: true };
    } catch {
      console.error("Email delivery failed");
    }
  return { link };
}
let maintenanceTimer;
const managed=cloud?cloud.route:fn=>fn;
if(cloud)app.get("/healthz",(q,r)=>r.sendStatus(cloud.healthy()?200:503));
app.use((q, r, next) => {
  r.set("Cache-Control", "no-store")
    .set("Referrer-Policy", "no-referrer")
    .set("Cross-Origin-Resource-Policy", "same-origin")
    .set(
      "Content-Security-Policy",
      "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
    )
    .set("X-Content-Type-Options", "nosniff");
  if (
    env.NODE_ENV === "production" &&
    (!q.secure ||
      q.get("host") !== new URL(origin).host ||
      (q.method === "POST" && q.get("origin") !== origin))
  )
    return r.sendStatus(403);
  next();
});
const notices = require("./notifications")({
  db,
  one,
  all,
  run,
  ops,
  check,
  today,
  persist:cloud?.commit,
  fileType,
  sealDocument,
});
const payments = require("./payments")({
  db, one, all, run, check, ops, notices, fileType, sealDocument,
});
if(!cloud){
notices.tick();
setInterval(() => notices.tick(), 60000).unref();
}
app.get("/alerts/stream", managed((q, r) =>
  notices.stream(
    digest(q.headers.cookie?.match(/(?:^|; *)school=([a-f0-9]+)/)?.[1] || ""),
    r,
  )),
);
app.get("/icons.js", (q, r) =>
  r.sendFile(__dirname + "/node_modules/lucide/dist/umd/lucide.min.js"),
);
app.get("/files/:type/:id", managed(async (q,r)=>{
  const key = digest(
    q.headers.cookie?.match(/(?:^|; *)school=([a-f0-9]+)/)?.[1] || "",
  );
  const user = one(
    "SELECT p.* FROM profiles p JOIN sessions s ON s.user=p.id WHERE s.key=? AND until>? AND life NOT IN ('Suspended','Discontinued')",
    key,
    Date.now(),
  );
  if (!user) return r.sendStatus(401);
  if (q.params.type === "issued") {
    const d = one(
      "SELECT * FROM issued WHERE id=? AND (student=? OR ?)",
      Number(q.params.id),
      user.id,
      Number(user.role === "admin"),
    );
    if (!d) return r.sendStatus(404);
    return r.attachment(d.kind + "-" + d.id + ".pdf").send(openDocument(d));
  }
  if (q.params.type === "announcement") {
    const d = notices.attachment(user, Number(q.params.id));
    if (!d) return r.sendStatus(404);
    r.set("Content-Security-Policy", "sandbox; default-src 'none'; frame-ancestors 'none'");
    return r.attachment(d.name).type(d.mime).send(openDocument(d));
  }
  if (q.params.type === "results") {
    if (!canEditResults(user)) return r.sendStatus(403);
    return results.template(r, user, Number(q.params.id));
  }
  const canView = user.role === "admin" || (["staff", "pro"].includes(user.role) && rolePermissions(user.role).viewStudents);
  if (q.params.type === "proof") {
    const d = payments.proof(user, Number(q.params.id), canView);
    if (!d) return r.sendStatus(404);
    r.set("Content-Security-Policy", "sandbox; default-src 'none'; frame-ancestors 'none'");
    const ext = { "application/pdf": ".pdf", "image/jpeg": ".jpg", "image/png": ".png" }[d.mime];
    return r.attachment("Payment-proof-" + d.receipt + ext).type(d.mime).send(openDocument(d));
  }
  const receipt = q.params.type === "receipt" ? payments.receipt(user, Number(q.params.id), canView) : null;
  return require("./reports").download({ q, r, user, one, all, check, ops, persist:cloud?.commit, receipt });
}));
app.get("/school.apk", (q, r) => r.download("dist/BRDES.apk"));
app.use(
  ["/api/announce", "/api/issue", "/api/document", "/api/previewImport", "/api/register", "/api/previewResults", "/api/importResults", "/api/collect"],
  express.json({ limit: "7mb" }),
);
app.use(express.static("public"), express.json({ limit: "180kb" }));
const jpeg = require("jpeg-js");
function preparePhoto(value) {
  if (value === undefined || value === null) return value;
  try {
    check(
      typeof value === "string" && value.startsWith("data:image/jpeg;base64,"),
    );
    const img = jpeg.decode(Buffer.from(value.slice(23), "base64"), {
      maxResolutionInMP: 0.07,
      maxMemoryUsageInMB: 12,
      tolerantDecoding: false,
    });
    check(img.width === 256 && img.height === 256);
    return jpeg.encode({ width: 256, height: 256, data: img.data }, 85).data;
  } catch {
    check(false, "Choose a valid profile picture.");
  }
}
function storePhoto(uid, image) {
  if (image === undefined) return;
  if (image === null) run("DELETE FROM photos WHERE user=?", uid);
  else
    run(
      "INSERT OR REPLACE INTO photos(user,version,image) VALUES(?,?,?)",
      uid,
      token(),
      image,
    );
}
app.get("/photo/:id", managed(async (q,r)=>{
  const key = digest(
    q.headers.cookie?.match(/(?:^|; *)school=([a-f0-9]+)/)?.[1] || "",
  );
  const photo = one(
    "SELECT image FROM photos JOIN sessions s ON s.key=? JOIN profiles p ON p.id=s.user WHERE s.until>? AND p.life NOT IN ('Suspended','Discontinued') AND photos.user=? AND (p.role='admin' OR p.id=photos.user)",
    key,
    Date.now(),
    Number(q.params.id),
  );
  if (!photo) return r.sendStatus(404);
  r.type("image/jpeg").send(Buffer.from(photo.image));
}));
const docKey =
  env.DB === ":memory:" ? crypto.randomBytes(32) : loadDocumentKey();
const backups = cloud ? cloud.backups :
  env.DB === ":memory:" ? null : require("./backup").schedule(db, docKey);
if(!cloud)backups?.start();
function loadDocumentKey() {
  const file = env.DOCUMENT_KEY_FILE || "private/documents.key";
  if (
    !fs.existsSync(file) &&
    !one("SELECT id FROM documents LIMIT 1") &&
    !one("SELECT id FROM issued LIMIT 1") &&
    !one("SELECT id FROM announcement_files LIMIT 1") &&
    !one("SELECT receipt FROM payment_proofs LIMIT 1")
  )
    fs.writeFileSync(file, crypto.randomBytes(32), { flag: "wx", mode: 0o600 });
  const key = fs.readFileSync(file);
  if (key.length !== 32) throw Error("Invalid document key");
  db.exec(
    "CREATE TABLE IF NOT EXISTS key_check(id INTEGER PRIMARY KEY, fingerprint TEXT)",
  );
  const fingerprint = digest(key);
  const stored = one("SELECT fingerprint FROM key_check WHERE id=1");
  if (stored && stored.fingerprint !== fingerprint)
    throw Error("Document key does not match this database.");
  if (!stored) {
    for (const table of ["documents", "issued"]) {
      const sample = one("SELECT * FROM " + table + " LIMIT 1");
      if (sample) openDocument(sample, key);
    }
    run("INSERT INTO key_check VALUES(1,?)", fingerprint);
  }
  return key;
}
function sealDocument(bytes, user, kind) {
  const iv = crypto.randomBytes(12),
    cipher = crypto.createCipheriv("aes-256-gcm", docKey, iv);
  cipher.setAAD(Buffer.from(user + ":" + kind));
  return Buffer.concat([
    iv,
    cipher.update(bytes),
    cipher.final(),
    cipher.getAuthTag(),
  ]);
}
app.get("/document/:id", managed(async (q,r)=>{
  const key = digest(
    q.headers.cookie?.match(/(?:^|; *)school=([a-f0-9]+)/)?.[1] || "",
  );
  const d = one(
    "SELECT d.*,p.id actor FROM documents d JOIN sessions s ON s.key=? JOIN profiles p ON p.id=s.user WHERE s.until>? AND p.life NOT IN ('Suspended','Discontinued') AND d.id=? AND (p.role='admin' OR p.id=d.student)",
    key,
    Date.now(),
    Number(q.params.id),
  );
  if (!d) return r.sendStatus(404);
  const bytes = openDocument(d);
  ops.log(
    d.actor,
    "Document accessed",
    "Document #" + d.id + " · Student #" + d.student,
  );
  if(cloud) await cloud.commit();
  r.set(
    "Content-Security-Policy",
    "sandbox; default-src 'none'; frame-ancestors 'none'",
  );
  if (d.mime === "application/pdf") r.attachment(d.kind + "-" + d.id + ".pdf");
  r.type(d.mime).send(bytes);
}));
function openDocument(d, key = docKey) {
  const data = Buffer.from(d.body),
    dec = crypto.createDecipheriv("aes-256-gcm", key, data.subarray(0, 12));
  dec.setAAD(Buffer.from(d.student + ":" + d.kind));
  dec.setAuthTag(data.subarray(-16));
  const bytes = Buffer.concat([
    dec.update(data.subarray(12, -16)),
    dec.final(),
  ]);
  return bytes;
}
function fileType(bytes) {
  if (bytes.length <= 20) return null;
  return bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a"
    ? "image/png"
    : bytes.subarray(0, 3).toString("hex") === "ffd8ff"
      ? "image/jpeg"
      : bytes.subarray(0, 5).toString() === "%PDF-" &&
          bytes.subarray(-1024).includes("%%EOF")
        ? "application/pdf"
        : null;
}
function saveDocument(user, b, id) {
  const kind = b.kind;
  check(["certificate", "aadhaar"].includes(kind));
  if (kind === "aadhaar")
    check(b.masked === "yes", "Confirm that the Aadhaar number is masked.");
  const label =
    kind === "aadhaar" ? "Masked Aadhaar" : String(b.label || "").trim();
  check(
    label && label.length <= 100,
    "Enter a certificate title (up to 100 characters).",
  );
  const old = id
    ? one(
        "SELECT id FROM documents WHERE student=? AND id=? AND kind=?",
        user,
        id,
        kind,
      )
    : null;
  check(!id || old, "Document not found.");
  if (!id && kind === "aadhaar")
    check(
      !one("SELECT id FROM documents WHERE student=? AND kind='aadhaar'", user),
      "Use Replace to change your Aadhaar.",
    );
  if (!id && kind === "certificate")
    check(
      one(
        "SELECT count(*) n FROM documents WHERE student=? AND kind='certificate'",
        user,
      ).n < 15,
      "Maximum 15 certificates.",
    );
  const bytes = Buffer.from(String(b.file || ""), "base64");
  check(
    bytes.length > 20 && bytes.length <= 5 * 1024 * 1024,
    "Choose a file up to 5 MB.",
  );
  const mime = fileType(bytes);
  check(mime, "Upload a PDF, JPEG or PNG file.");
  if (kind === "aadhaar" && mime === "application/pdf")
    check(
      !/(?:^|\D)[2-9]\d{3}[ -]?\d{4}[ -]?\d{4}(?!\d)/.test(
        bytes.toString("latin1").replace(/\d{10} \d{5} [nf]/g, ""),
      ),
      "Possible unmasked ID in PDF. Upload a masked copy.",
    );
  const args = [label, mime, Date.now(), sealDocument(bytes, user, kind)];
  if (old)
    run(
      "UPDATE documents SET review='Pending',feedback='',reviewed=NULL,label=?,mime=?,updated=?,body=? WHERE id=?",
      ...args,
      id,
    );
  else
    run(
      "INSERT INTO documents(label,mime,updated,body,student,kind) VALUES(?,?,?,?,?,?)",
      ...args,
      user,
      kind,
    );
}
const attempts = new Map();
setInterval(() => {
  attempts.clear();
  if(!cloud)run("DELETE FROM sessions WHERE until<?", Date.now());
}, 600000).unref();
function check(ok, msg = "Check all fields") {
  if (!ok) throw Object.assign(Error(msg), { safe: true });
}
function deleteStudent(id, actor) {
  run("DELETE FROM users WHERE id=? AND role='student'", id);
  ops.log(actor, "Deleted student", "#" + id);
}
app.post("/api/:action", managed(async (q,r)=>{
  check(q.is("application/json"));
  const a = q.params.action,
    b = q.body,
    id = Number(b.id) || 0;
  const str = (k) =>
      String(b[k] ?? "")
        .trim()
        .slice(0, 500),
    email = str("email").toLowerCase(),
    pass = str("password");
  const key = digest(
    q.headers.cookie?.match(/(?:^|; *)school=([a-f0-9]+)/)?.[1] || "",
  );
  if (["login", "forgot", "reset"].includes(a)) {
    const ip = q.ip + a;
    attempts.set(ip, (attempts.get(ip) || 0) + 1);
    check(
      attempts.get(ip) < (a === "forgot" ? 6 : 40),
      "Please try again in ten minutes.",
    );
    const u =
      a === "reset"
        ? null
        : one("SELECT * FROM users WHERE phone=?", mobile(b.phone));
    if (a === "forgot") {
      if (u?.email && transport) await invite(u);
      return r.json({ enabled: !!transport });
    }
    if (a === "login") {
      check(
        u?.password && hash(pass, u.password.split(":")[0]) === u.password,
        "Incorrect mobile number or password.",
      );
      check(
        !["Suspended", "Discontinued"].includes(u.life),
        "Access " + u.life.toLowerCase() + ". Contact your coordinator.",
      );
      const t = token();
      run(
        "INSERT INTO sessions VALUES(?,?,?)",
        digest(t),
        u.id,
        Date.now() + 43200000,
      );
      r.cookie("school", t, {
        httpOnly: true,
        sameSite: "strict",
        secure: origin.startsWith("https:"),
        maxAge: 43200000,
      });
      return r.json({});
    }
  }
  if (a === "logout") {
    run("DELETE FROM sessions WHERE key=?", key);
    return r.clearCookie("school").json({});
  }
  const session = one(
    "SELECT p.* FROM profiles p JOIN sessions s ON s.user=p.id WHERE s.key=? AND until>?",
    key,
    Date.now(),
  );
  if (a === "reset" || a === "password") {
    const uid =
      a === "reset"
        ? one(
            "SELECT user FROM resets WHERE key=? AND until>?",
            digest(str("token")),
            Date.now(),
          )?.user
        : session?.id;
    check(uid, "Invalid or expired link or session.");
    if (a === "password") {
      const h = one("SELECT password FROM users WHERE id=?", uid).password;
      check(
        hash(str("current"), h.split(":")[0]) === h,
        "Incorrect current password.",
      );
    }
    check(pass.length >= 10, "Use at least 10 characters.");
    run("UPDATE users SET password=? WHERE id=?", hash(pass), uid);
    if (session?.role === "admin" && a === "password")
      ops.log(session.id, "Password change", "Coordinator account");
    run("DELETE FROM resets WHERE user=?", uid);
    run("DELETE FROM sessions WHERE user=?", uid);
    return r.clearCookie("school").json({});
  }
  if (
    !session ||
    ["Suspended", "Discontinued"].includes(session.life)
  )
    return r.status(401).json({
      error: session ? "Your account access is disabled." : "Sign in to continue.",
    });
  const admin = session.role === "admin";
  const pro = session.role === "pro";
  const staff = session.role === "staff";
  const admissionsUser = pro || staff;
  if (a === "permissions") {
    if (!admin) return r.status(403).json({error:"Admin only"});
    const role = str("role");
    check(Object.hasOwn(permissionKeys, role), "Choose an editable role.");
    const settings = b.settings;
    const keys = permissionKeys[role];
    check(settings && Object.keys(settings).length === keys.length &&
      keys.every(k => typeof settings[k] === "boolean"), "Invalid permissions.");
    run("INSERT OR REPLACE INTO role_permissions(role,settings) VALUES(?,?)", role, JSON.stringify(settings));
    ops.log(session.id, "Updated permissions", role + " " + JSON.stringify(settings));
    return r.json({});
  }
  const permissions = admin ? undefined : rolePermissions(session.role);
  if ((staff && a === "teamMember" && !permissions.createPro) ||
      (admissionsUser && a === "save" && !permissions.createStudent) ||
      (session.role === "student" && (
        (a === "personal" && !permissions.editPersonal) ||
        (["document", "removeDocument"].includes(a) && !permissions.manageDocuments))))
    return r.status(403).json({error:"This action is disabled for your role."});
  if ((admin || session.role === "staff") && a === "teamMember") {
    const role = str("role"), name = str("name");
    check(name && ["staff", "pro"].includes(role), "Check name and role.");
    if (!admin && (role !== "pro" || (b.managerId && Number(b.managerId) !== session.id)))
      return r.status(403).json({error:"Staff can only add PROs to their own team."});
    const manager = admin && role === "pro" && b.managerId ? Number(b.managerId) : session.id;
    if (manager !== session.id)
      check(manager && one("SELECT id FROM users WHERE role='staff' AND id=?", manager), "Select a staff member.");
    const member = run(
      "INSERT INTO users(name,phone,role,managerId,certificate) VALUES(?,?,?,?,'')",
      name, mobile(b.phone), role, manager,
    ).lastInsertRowid;
    ops.log(session.id, "Added " + role, "#" + member + " under #" + manager);
    return r.json(await invite(one("SELECT * FROM users WHERE id=?", member)));
  }
  if (a === "assignPro") {
    if (!admin) return r.status(403).json({error:"Admin only"});
    const member = one("SELECT id,managerId FROM users WHERE role='pro' AND id=?", id);
    check(member, "Select a PRO.");
    const manager = Number(b.managerId);
    check(manager === session.id || one("SELECT id FROM users WHERE role='staff' AND id=?", manager), "Select a staff member.");
    run("UPDATE users SET managerId=? WHERE id=?", manager, id);
    ops.log(session.id, "Moved pro", "#" + id + " from #" + member.managerId + " to #" + manager);
    return r.json({});
  }
  const team = () => all(
    "SELECT id,name,phone,role,managerId,password IS NOT NULL ready FROM users WHERE role IN ('staff','pro') AND (? OR managerId=?) ORDER BY name",
    Number(admin), session.id,
  );
  if (admin || (admissionsUser && permissions.viewStudents)) {
    const outcome = await results.action(a, b, id, str, session, canEditResults(session));
    if (outcome) return r.json(outcome);
  }
  if (a === "collect" && session.role !== "student")
    return r.json(payments.collect(b, str, session, canEditResults(session)));
  if (admissionsUser) {
    const mine = pro ? "managerId=?" : "managerId IN (SELECT id FROM users WHERE role='pro' AND managerId=?)";
    if (a === "data") return r.json({
      me: session,
      permissions,
      team: pro ? [] : team(),
      colleges: !permissions.createStudent ? [] : all("SELECT * FROM colleges WHERE archived=0 AND universityArchived=0 ORDER BY university,college"),
      students: !permissions.viewStudents ? [] : all(
        "SELECT id,name,phone,managerId,course,admitted,admissionNumber,batch,studyGroup,college,life,balance,deletable," +
        "(SELECT password IS NOT NULL FROM users WHERE id=p.id) ready," +
        "(SELECT count(*) FROM results WHERE student=p.id) resultCount," +
        "(SELECT count(*) FROM results WHERE student=p.id AND result<>'Passed') failedCount " +
        "FROM profiles p WHERE role='student' AND " + mine + " ORDER BY id DESC", session.id,
      ),
      payments: !permissions.viewStudents ? [] : payments.list(session),
      records: !permissions.viewStudents ? [] : all(
        "SELECT id,student,kind,title,date,total,paid FROM records WHERE kind='Fees' AND student IN (SELECT id FROM users WHERE role='student' AND " + mine + ") ORDER BY date,id",
        session.id,
      ),
    });
    if (a === "invite") {
      const target = one(
        "SELECT * FROM users WHERE id=? AND ((role='student' AND ? AND " + mine + ") OR (role='pro' AND ? AND managerId=?))",
        id, Number(permissions.viewStudents && permissions.createStudent), session.id, Number(staff && permissions.createPro), session.id,
      );
      if (!target) return r.status(403).json({error:"You can send links only to people in your list."});
      // A new link resets the password, so an account already in use stays with the admin.
      check(!target.password, "This account is already set up. Ask Admin for a new link.");
      ops.log(session.id, "Access link", target.role + " #" + id);
      return r.json(await invite(target));
    }
    if (pro && a === "delete" && b.kind === "Students") {
      if (!permissions.viewStudents || !permissions.createStudent)
        return r.status(403).json({error:"This action is disabled for your role."});
      const target = one("SELECT deletable FROM profiles WHERE role='student' AND id=? AND managerId=?", id, session.id);
      if (!target) return r.status(403).json({error:"You can delete only your own students."});
      check(target.deletable, "A student can be deleted only after passing all examinations and clearing all fees.");
      deleteStudent(id, session.id);
      return r.json({});
    }
    if (a !== "save" || str("kind") !== "Students" || id || str("certificate"))
      return r.status(403).json({error:"Access denied."});
  }
  if (a === "data")
    return r.json({
      me: session,
      permissions: admin ? Object.fromEntries(Object.keys(permissionKeys).map(role => [role, rolePermissions(role)])) : permissions,
      team: admin ? team() : undefined,
      backup: admin && backups ? backups.status() : undefined,
      ...ops.data(session),
      ...(admin ? { payments: payments.list(session) } : {}),
      ...services.data(session),
      ...notices.data(session),
      documents: all(
        "SELECT id,student,kind,label,mime,updated,review,feedback,reviewed FROM documents WHERE ? OR student=? ORDER BY updated DESC",
        Number(admin),
        session.id,
      ),
      colleges: admin
        ? all("SELECT * FROM colleges ORDER BY university,college")
        : undefined,
      students: admin
        ? all("SELECT * FROM profiles WHERE role='student' ORDER BY id DESC")
        : [session],
      records: all("SELECT id,student,kind,title,date,details,total,paid FROM records WHERE kind='Fees' AND (? OR student=?) ORDER BY date,id", Number(admin), session.id),
    });
  const notification = !admissionsUser && notices.action(a, session, b, id, str);
  if (notification) return r.json(notification);
  const service = !admissionsUser && services.action(a, b, id, str, session);
  if (service) return r.json(service);
  if (!admin && a === "document") {
    saveDocument(session.id, b, id);
    ops.log(
      session.id,
      id ? "Document replaced" : "Document uploaded",
      "Student #" + session.id + " · " + b.kind,
    );
    return r.json({});
  }
  if ((!admin && a === "removeDocument") || (admin && a === "purgeCard")) {
    check(
      (admin
        ? run(
            "DELETE FROM documents WHERE id=? AND kind='aadhaar' AND updated=?",
            id,
            Number(b.version),
          )
        : run("DELETE FROM documents WHERE id=? AND student=?", id, session.id)
      ).changes,
      "Document not found.",
    );
    ops.log(session.id, "Document removed", "Document #" + id);
    return r.json({});
  }
  if (admin && a === "backup" && backups) {
    check(!backups.status().active, "Backup already running.");
    await backups.create();
    ops.log(session.id, "Backup", "Encrypted snapshot created");
    return r.json({});
  }
  if (!admin && a === "personal") {
    const dob = str("dob"),
      address = str("address");
    check(
      address &&
        /^\d{4}-\d\d-\d\d$/.test(dob) &&
        Number.isFinite(Date.parse(dob)) &&
        new Date(dob).toISOString().slice(0, 10) === dob &&
        Date.parse(dob) < Date.now(),
      "Enter your birth date and address.",
    );
    run(
      "UPDATE users SET dob=?,address=? WHERE id=?",
      dob,
      address,
      session.id,
    );
    return r.json({});
  }
  if (!admin && !admissionsUser) return r.status(403).json({ error: "Admin only" });
  const result = admissionsUser ? undefined : await ops.action(a, b, id, str, session.id);
  if (result !== undefined) return r.json(result);
  const log = (event, detail) => ops.log(session.id, event, detail);
  if (a === "institution") {
    const clean = (k) => str(k).replace(/\s+/g, " ");
    const university = clean("university"),
      college = clean("college");
    check(
      university &&
        college &&
        university.length <= 150 &&
        college.length <= 150,
      "Enter both names (up to 150 characters).",
    );
    check(
      !one(
        "SELECT id FROM colleges WHERE university=? AND universityArchived=1",
        university,
      ),
      "Restore this university first.",
    );
    const canonical =
      one("SELECT university FROM colleges WHERE university=?", university)
        ?.university || university;
    check(
      !one(
        "SELECT id FROM colleges WHERE university=? AND college=?",
        canonical,
        college,
      ),
      "This college is already listed under that university.",
    );
    const cid = run(
      "INSERT INTO colleges(university,college) VALUES(?,?)",
      canonical,
      college,
    ).lastInsertRowid;
    log("Added college", college + " · " + canonical);
    return r.json({ cid });
  }
  if (a === "mobile") {
    const h = one("SELECT password FROM users WHERE id=?", session.id).password;
    check(
      hash(str("current"), h.split(":")[0]) === h,
      "Incorrect current password.",
    );
    run("UPDATE users SET phone=? WHERE id=?", mobile(b.phone), session.id);
    log("Changed mobile", "Coordinator account");
    run("DELETE FROM sessions WHERE user=? AND key<>?", session.id, key);
    run("DELETE FROM resets WHERE user=?", session.id);
    return r.json({});
  }
  const student = (n) =>
    one("SELECT * FROM users WHERE role='student' AND id=?", n);
  if (a === "photo") {
    check((id === session.id || student(id)) && b.photo !== undefined);
    storePhoto(id, preparePhoto(b.photo));
    log("Profile picture", "Account #" + id);
    return r.json({});
  }
  if (a === "invite") {
    const recipient = one("SELECT * FROM users WHERE id=? AND role IN ('student','staff','pro')", id);
    check(recipient);
    log("Access link", recipient.role + " #" + id);
    return r.json(await invite(recipient));
  }
  if (a === "delete") {
    if (b.kind === "Students") {
      check(student(id));
      deleteStudent(id, session.id);
    } else {
      const rec = one("SELECT id,kind,title FROM records WHERE kind='Fees' AND id=?", id);
      check(
        rec && !one("SELECT id FROM payments WHERE fee=?", id),
        "Fees with payment history cannot be deleted.",
      );
      run("DELETE FROM records WHERE id=?", id);
      log("Deleted " + rec.kind, "#" + id + " · " + rec.title);
    }
  } else if (a === "save") {
    const k = str("kind");
    const cid = Number(b.collegeId) || null;
    if (k === "Students" || b.collegeId)
      check(
        cid && one("SELECT id FROM colleges WHERE id=?", cid),
        "Select a registered university and college.",
      );
    if (k === "Students") {
      check(
        str("name") &&
          str("course") &&
          (!email || /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email)),
      );
      const previous = id ? student(id) : null;
      check(
        previous?.collegeId === cid ||
          one(
            "SELECT id FROM colleges WHERE id=? AND archived=0 AND universityArchived=0",
            cid,
          ),
        "Select an active college.",
      );
      check(
        previous?.batch === str("batch") ||
          !one(
            "SELECT id FROM academics WHERE kind='Batch' AND name=? AND archived=1",
            str("batch"),
          ),
        "Select an active batch.",
      );
      const admitted = Object.hasOwn(b, "admitted")
        ? str("admitted") || null
        : previous?.admitted || (id ? null : today());
      check(
        !admitted || (validDate(admitted) && admitted <= today()),
        "Check admission date.",
      );
      check(
        !str("certificate") ||
          (validDate(str("certificate")) && str("certificate") <= today()),
        "Receipt date cannot be in the future.",
      );
      check(
        !str("admissionNumber") ||
          !one(
            "SELECT id FROM users WHERE collegeId=? AND admissionNumber=? COLLATE NOCASE AND id<>?",
            cid,
            str("admissionNumber"),
            id,
          ),
        "Admission number already used at this college.",
      );
      function rememberBatch() {
        if (str("batch"))
          run(
            "INSERT OR IGNORE INTO academics(kind,name) VALUES('Batch',?)",
            str("batch"),
          );
      }
      const manager = pro ? session.id : Object.hasOwn(b, "managerId")
        ? Number(b.managerId) || null : previous ? previous.managerId : session.id;
      if (staff) {
        if (!manager || !one("SELECT id FROM users WHERE role='pro' AND id=? AND managerId=?", manager, session.id))
          return r.status(403).json({error:"Select a PRO from your team."});
      } else if (admin && manager !== session.id && manager !== null) {
        check(one("SELECT id FROM users WHERE role='pro' AND id=?", manager), "Select a PRO.");
      }
      // Only an admin decides this, because it lets the PRO delete the account.
      const examsPassed = admin && Object.hasOwn(b, "examsPassed")
        ? Number(str("examsPassed") === "1") : previous?.examsPassed || 0;
      const photo = preparePhoto(b.photo);
      const phone = mobile(b.phone);
      const args = [
        manager, email || null,
        str("name"),
        str("course"),
        phone,
        str("dob"),
        str("address"),
        str("certificate"),
        examsPassed,
        cid,
        admitted,
        ...["admissionNumber", "batch", "studyGroup", "fatherName"].map((k) =>
          Object.hasOwn(b, k) ? str(k) : null,
        ),
      ];
      if (id) {
        const old = student(id);
        check(old);
        run(
          "UPDATE users SET managerId=?,email=?,name=?,course=?,phone=?,dob=?,address=?,certificate=?,examsPassed=?,collegeId=?,admitted=?,admissionNumber=coalesce(?,admissionNumber),batch=coalesce(?,batch),studyGroup=coalesce(?,studyGroup),fatherName=coalesce(?,fatherName) WHERE id=?",
          ...args,
          id,
        );
        storePhoto(id, photo);
        log(
          "Edited student",
          "#" +
            id +
            " · " +
            [
              "name",
              "phone",
              "collegeId",
              "email",
              "course",
              "batch",
              "studyGroup",
              "admissionNumber",
              "fatherName",
              "dob",
              "address",
              "certificate",
              "examsPassed",
              "admitted",
            ]
              .filter(
                (k) => Object.hasOwn(b, k) && String(old[k] ?? "") !== str(k),
              )
              .join(", "),
        );
        ops.revoke();
        rememberBatch();
        if (old.phone !== phone || old.email !== (email || null)) {
          run("DELETE FROM sessions WHERE user=?", id);
          run("UPDATE users SET password=NULL WHERE id=?", id);
          return r.json(await invite(student(id)));
        }
      } else {
        const n = run(
          "INSERT INTO users(managerId,email,name,course,phone,dob,address,certificate,examsPassed,collegeId,admitted,admissionNumber,batch,studyGroup,fatherName,role) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'student')",
          ...args,
        ).lastInsertRowid;
        storePhoto(n, photo);
        log("Registered student", "#" + n);
        rememberBatch();
        return r.json(await invite(student(n)));
      }
    } else {
      const n = Number(b.student) || null;
      check(
        k === "Fees" && student(n) && !cid &&
          str("title") &&
          /^\d{4}-\d\d-\d\d$/.test(str("date")) &&
          Number.isFinite(Date.parse(str("date"))),
      );
      const num = x => Number(str(x));
        check(
          num("total") > 0 &&
            num("paid") >= 0 &&
            num("paid") <= num("total") &&
            num("total") < 1e9,
          "Check fee and paid amounts.",
        );
      const args = [
        n,
        k,
        str("title"),
        str("date"),
        str("details"),
        Math.round(num("total") * 100), Math.round(num("paid") * 100),
      ];
      ops.record({ args, id, b, str, actor: session.id });
    }
  } else check(false);
  r.json({});
}));
if(cloud){
  await cloud.bind(db);
  let working;
  async function runMaintenance() {
    await cloud.serial(async () => {
      run("DELETE FROM sessions WHERE until<?", Date.now());
      await cloud.daily();
    });
    // Let interactive requests run between outbound messages.
    for (let i = 0; i < 50; i++) {
      if (!(await cloud.serial(() => notices.tick(i > 0)))) break;
    }
  }
  const maintenance = () => working ||= runMaintenance().finally(() => { working = null });
  app.post("/jobs/maintenance",async(q,r)=>{
    if((env.BRDES_JOB_TOKEN || "").trim().length < 32)return r.sendStatus(403);
    if(digest(q.get("authorization")||"")!==digest("Bearer "+env.BRDES_JOB_TOKEN))return r.sendStatus(403);
    await maintenance();
    r.sendStatus(204);
  });
  maintenanceTimer=setInterval(()=>maintenance().catch(()=>console.error("Maintenance failed")),60000).unref();
}
app.use((e, q, r, next) =>
  r.status(e.unavailable?503:400).json({
    error: e.safe||e.unavailable
      ? e.message
      : e.message.includes("UNIQUE")
        ? e.message.includes("users.phone")
          ? "Mobile number already in use."
          : "Email already in use."
        : "Unable to process request.",
  }),
);
const listener=app.listen(env.PORT || 3000, env.HOST || "127.0.0.1", () =>
  console.log(origin),
);
if(cloud)listener.once("close",()=>{clearInterval(maintenanceTimer);db.close();cloud.clean()});
return listener;
}
module.exports=launch;
if(require.main===module){if(process.env.RENDER==="true")throw Error("Use node cloud/start.js on Render");launch();}
