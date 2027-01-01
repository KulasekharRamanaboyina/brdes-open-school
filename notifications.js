const dayMs = 86400000;
function install({
  db,
  one,
  all,
  run,
  ops,
  check,
  today,
  env = process.env,
  send = fetch,
  persist,
  fileType,
  sealDocument,
}) {
  db.exec(`
CREATE TABLE IF NOT EXISTS preferences(student INTEGER PRIMARY KEY REFERENCES users ON DELETE CASCADE,phone TEXT,sms INTEGER,whatsapp INTEGER);
CREATE TABLE IF NOT EXISTS announcements(id INTEGER PRIMARY KEY AUTOINCREMENT,collegeId INTEGER REFERENCES colleges, title TEXT,body TEXT,created INTEGER);
CREATE TABLE IF NOT EXISTS announcement_files(id INTEGER PRIMARY KEY AUTOINCREMENT,announcement INTEGER NOT NULL REFERENCES announcements ON DELETE CASCADE,name TEXT NOT NULL,mime TEXT NOT NULL,body BLOB NOT NULL);
CREATE INDEX IF NOT EXISTS files_by_post ON announcement_files(announcement);
CREATE TABLE IF NOT EXISTS notices(id INTEGER PRIMARY KEY AUTOINCREMENT,student INTEGER REFERENCES users ON DELETE CASCADE, uniqueKey TEXT, title TEXT,body TEXT,created INTEGER,seen INTEGER,recordId INTEGER,announcement INTEGER REFERENCES announcements, UNIQUE(student,uniqueKey));
CREATE TABLE IF NOT EXISTS deliveries(notice INTEGER REFERENCES notices ON DELETE CASCADE,channel TEXT,status TEXT,PRIMARY KEY(notice,channel));
CREATE INDEX IF NOT EXISTS notices_by_student ON notices(student,id);
CREATE INDEX IF NOT EXISTS notices_by_post ON notices(announcement);
CREATE INDEX IF NOT EXISTS pending_messages ON deliveries(status,notice);
`);
  if (!all("PRAGMA table_info(notices)").some((c) => c.name === "receipt"))
    db.exec("ALTER TABLE notices ADD COLUMN receipt INTEGER");
  const enabled = !!(
    env.TWILIO_ACCOUNT_SID &&
    env.TWILIO_AUTH_TOKEN &&
    env.NOTIFICATIONS_LIVE === "yes"
  );
  const channels = {
    sms: !!(enabled && env.TWILIO_SMS_FROM),
    whatsapp: !!(enabled && env.TWILIO_WHATSAPP_FROM && env.TWILIO_CONTENT_SID),
  };
  const active =
    "role='student' AND life NOT IN ('Suspended','Discontinued')";
  const preferences = (u) =>
    one(
      "SELECT sms,whatsapp FROM preferences WHERE student=? AND phone=?",
      u.id,
      u.phone,
    ) || { sms: 0, whatsapp: 0 };
  function notify(u, key, title, body, record = null, announcement = null, receipt = null) {
    const result = run(
      "INSERT INTO notices(student,uniqueKey,title,body,created,recordId,announcement,receipt) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(student,uniqueKey) DO NOTHING",
      u.id,
      key,
      title,
      body,
      Date.now(),
      record,
      announcement,
      receipt,
    );
    if (!result.changes) return;
    const prefs = preferences(u);
    for (const channel of Object.keys(channels))
      if (channels[channel] && prefs[channel])
        run(
          "INSERT INTO deliveries VALUES(?,?,'Queued')",
          result.lastInsertRowid,
          channel,
        );
  }
  function reminderBody(r) {
    return (
      r.title +
      " · " +
      "INR " + ((r.total - r.paid) / 100).toFixed(2) + " due " + r.date
    );
  }
  function reminders(day = today()) {
    const records = all(
      `SELECT r.*,p.phone FROM records r JOIN profiles p ON r.student=p.id WHERE ${active} AND r.kind='Fees' AND r.total>r.paid
        AND NOT EXISTS(SELECT 1 FROM notices WHERE student=r.student AND uniqueKey=r.id||'/'||r.date||'/'||?)`,
      day,
    );
    for (const r of records) {
      const days = (Date.parse(r.date) - Date.parse(day)) / dayMs;
      const fee = r.kind === "Fees";
      if (
        ![7, 3, 1, 0].includes(days) &&
        !(fee && (days === -1 || (days < 0 && days % 7 === 0)))
      )
        continue;
      const when =
        days === 0
          ? "today"
          : days === 1
            ? "tomorrow"
            : days > 0
              ? "in " + days + " days"
              : -days + " day" + (days === -1 ? "" : "s") + " overdue";
      notify(
        { id: r.student, phone: r.phone },
        [r.id, r.date, day].join("/"),
        (days < 0 ? "Fee " : "Fee due ") + when,
        reminderBody(r),
        r.id,
      );
    }
  }
  // Files travel as base64 JSON, so the total must stay under the 7 MB request limit.
  function readFiles(files = []) {
    check(Array.isArray(files) && files.length <= 5, "Attach up to 5 files.");
    let total = 0;
    return files.map((f) => {
      const bytes = Buffer.from(String(f?.file || ""), "base64");
      total += bytes.length;
      check(total <= 5 * 1024 * 1024, "Attachments can total up to 5 MB.");
      const mime = fileType(bytes);
      check(mime, "Attach only PDF, JPEG or PNG files.");
      const base = String(f.name || "")
        .replace(/[\u0000-\u001f\u007f\\/:*?"<>|]/g, " ")
        .replace(/\.[^.]*$/, "")
        .trim()
        .slice(0, 100);
      const ext = { "application/pdf": ".pdf", "image/jpeg": ".jpg", "image/png": ".png" }[mime];
      return { name: (base || "Attachment") + ext, mime, bytes };
    });
  }
  // Admins can open every attachment, students only those sent to them.
  const visibleFile =
    "(? OR announcement IN (SELECT announcement FROM notices WHERE student=?))";
  function attachments(u) {
    return all(
      "SELECT id,announcement,name,mime FROM announcement_files WHERE " + visibleFile + " ORDER BY id",
      Number(u.role === "admin"),
      u.id,
    );
  }
  function attachment(u, id) {
    return one(
      "SELECT *,announcement student,'announcement' kind FROM announcement_files WHERE id=? AND " + visibleFile,
      id,
      Number(u.role === "admin"),
      u.id,
    );
  }
  function data(u) {
    if (u.role === "admin")
      return {
        channels,
        attachments: attachments(u),
        announcements: all(
          `SELECT a.*,c.college,(SELECT count(*) FROM notices WHERE announcement=a.id) recipients,(SELECT count(*) FROM notices WHERE announcement=a.id AND seen IS NOT NULL) readers FROM announcements a JOIN colleges c ON c.id=a.collegeId ORDER BY a.id DESC`,
        ),
        deliveryStats: all(
          "SELECT channel,status,count(*) n FROM deliveries GROUP BY channel,status",
        ),
      };
    return {
      channels,
      attachments: attachments(u),
      preferences: preferences(u),
      notices: all(
        "SELECT id,title,body,created,seen,recordId,announcement,receipt FROM notices WHERE student=? AND (recordId IS NULL OR recordId IN (SELECT id FROM records WHERE kind='Fees')) ORDER BY id DESC",
        u.id,
      ),
    };
  }
  function action(a, u, b, id, str) {
    if (u.role === "admin" && a === "announce") {
      const collegeId = Number(b.collegeId),
        title = str("title"),
        body = str("body");
      check(
        title &&
          title.length <= 100 &&
          body &&
          b.body.length <= 500 &&
          one(
            "SELECT id FROM colleges WHERE id=? AND archived=0 AND universityArchived=0",
            collegeId,
          ),
        "Choose an active institution and enter a title and message.",
      );
      const files = readFiles(b.files);
      const audience = all(
        "SELECT id,phone FROM profiles WHERE collegeId=? AND " + active,
        collegeId,
      );
      check(audience.length, "No eligible students at this institution.");
      db.exec("BEGIN IMMEDIATE");
      try {
        const post = run(
          "INSERT INTO announcements(collegeId,title,body,created) VALUES(?,?,?,?)",
          collegeId,
          title,
          body,
          Date.now(),
        ).lastInsertRowid;
        for (const f of files)
          run(
            "INSERT INTO announcement_files(announcement,name,mime,body) VALUES(?,?,?,?)",
            post,
            f.name,
            f.mime,
            sealDocument(f.bytes, post, "announcement"),
          );
        for (const student of audience)
          notify(student, "post/" + post, title, body, null, post);
        ops.log(
          u.id,
          "Announcement",
          "College #" + collegeId + " · " + audience.length + " recipients",
        );
        db.exec("COMMIT");
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
      return { recipients: audience.length };
    }
    if (u.role !== "student") return;
    if (a === "inbox") return data(u);
    if (a === "readNotice") {
      check(Number.isSafeInteger(id) && id > 0);
      run(
        "UPDATE notices SET seen=? WHERE student=? AND seen IS NULL AND " +
          (b.all === true ? "id<=?" : "id=?"),
        Date.now(),
        u.id,
        id,
      );
      return data(u);
    }
    if (a === "preferences") {
      run(
        "INSERT OR REPLACE INTO preferences VALUES(?,?,?,?)",
        u.id,
        u.phone,
        Number(channels.sms && b.sms === "yes"),
        Number(channels.whatsapp && b.whatsapp === "yes"),
      );
      return {};
    }
  }
  let busy = false;
  async function deliver() {
    if (busy || !enabled) return;
    busy = true;
    try {
      for (const job of all(
        "SELECT * FROM deliveries WHERE status='Queued' ORDER BY notice LIMIT " +
          (persist ? 1 : 50),
      )) {
        const { channel, notice } = job;
        const status = (v) =>
          run(
            "UPDATE deliveries SET status=? WHERE notice=? AND channel=?",
            v,
            notice,
            channel,
          );
        const n = one(
          `SELECT n.*,p.phone,p.id uid FROM notices n JOIN profiles p ON n.student=p.id WHERE n.id=? AND ${active}`,
          notice,
        );
        if (
          !n ||
          !channels[channel] ||
          !preferences({ id: n.uid, phone: n.phone })[channel] ||
          Date.now() - n.created > dayMs
        ) {
          status("Skipped");
          continue;
        }
        if (n.recordId) {
          const r = one(
            "SELECT * FROM records WHERE student=? AND id=?",
            n.student,
            n.recordId,
          );
          if (
            !r ||
            n.uniqueKey !== [r.id, r.date, today()].join("/") ||
            r.kind !== "Fees" || r.total <= r.paid
          ) {
            status("Skipped");
            continue;
          }
          n.body = reminderBody(r);
        }
        const wa = channel === "whatsapp",
          sid = env.TWILIO_ACCOUNT_SID;
        const payload = wa
          ? {
              From: "whatsapp:" + env.TWILIO_WHATSAPP_FROM,
              To: "whatsapp:+91" + n.phone,
              ContentSid: env.TWILIO_CONTENT_SID,
              ContentVariables: JSON.stringify({
                1: n.title,
                2: n.body.replace(/\s+/g, " "),
              }),
            }
          : {
              From: env.TWILIO_SMS_FROM,
              To: "+91" + n.phone,
              Body: "BRDES: " + n.title + " - " + n.body,
            };
        status("Sending");
        if (persist) await persist();
        try {
          const result = await send(
            "https://api.twilio.com/2010-04-01/Accounts/" +
              encodeURIComponent(sid) +
              "/Messages.json",
            {
              method: "POST",
              redirect: "error",
              headers: {
                Authorization:
                  "Basic " +
                  Buffer.from(sid + ":" + env.TWILIO_AUTH_TOKEN).toString(
                    "base64",
                  ),
              },
              body: new URLSearchParams(payload),
              signal: AbortSignal.timeout(12000),
            },
          );
          status(result.ok ? "Accepted" : "Failed");
        } catch {
          status("Failed");
        }
      }
    } finally {
      busy = false;
    }
  }
  function tick(dispatchOnly = false) {
    const hour = new Date(Date.now() + 330 * 60000).getUTCHours();
    if (!dispatchOnly && hour >= 7) reminders();
    if (hour >= 7 && hour < 20)
      return deliver()
        .then(
          () =>
            !!(
              persist &&
              enabled &&
              one("SELECT 1 FROM deliveries WHERE status='Queued' LIMIT 1")
            ),
        )
        .catch((e) => {
          if (persist) throw e;
          console.error("Notification dispatch failed");
        });
  }
  function stream(key, r) {
    let last = 0;
    function update() {
      const u = one(
        "SELECT p.id FROM profiles p JOIN sessions s ON s.user=p.id WHERE s.key=? AND s.until>? AND " +
          active,
        key,
        Date.now(),
      );
      if (!u) return r.headersSent ? r.end() : r.sendStatus(401);
      if (!r.headersSent)
        r.type("text/event-stream")
          .set("X-Accel-Buffering", "no")
          .flushHeaders();
      const id = one(
        "SELECT max(id) id FROM notices WHERE student=? AND (recordId IS NULL OR recordId IN (SELECT id FROM records WHERE kind='Fees')) AND seen IS NULL",
        u.id,
      ).id;
      if (id > last) {
        last = id;
        r.write("data: " + id + "\n\n");
      } else r.write(": heartbeat\n\n");
    }
    const timer = setInterval(update, 15000);
    r.on("close", () => clearInterval(timer));
    update();
  }
  return { action, notify, attachment, data, tick, stream, deliver, reminders };
}
module.exports = install;
