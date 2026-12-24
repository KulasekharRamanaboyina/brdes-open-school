const today = () =>
  new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Kolkata" });
const validDate = (s) =>
  /^\d{4}-\d\d-\d\d$/.test(s) &&
  Number.isFinite(Date.parse(s)) &&
  new Date(s).toISOString().slice(0, 10) === s;
function install({ db, run, one, all, check, mobile }) {
  const columns = {
    users: { life: "TEXT DEFAULT 'Active'", admitted: "TEXT" },
    colleges: {
      archived: "INTEGER DEFAULT 0",
      universityArchived: "INTEGER DEFAULT 0",
    },
    records: { semester: "TEXT DEFAULT ''", backlog: "INTEGER DEFAULT 0" },
    documents: {
      review: "TEXT DEFAULT 'Pending'",
      feedback: "TEXT DEFAULT ''",
      reviewed: "INTEGER",
    },
  };
  for (const [table, fields] of Object.entries(columns)) {
    const existing = all("PRAGMA table_info(" + table + ")");
    for (const [key, type] of Object.entries(fields))
      if (!existing.some((x) => x.name === key))
        db.exec("ALTER TABLE " + table + " ADD COLUMN " + key + " " + type);
  }
  db.exec(`
 CREATE TABLE IF NOT EXISTS academics(id INTEGER PRIMARY KEY,kind TEXT,name TEXT COLLATE NOCASE,archived INTEGER DEFAULT 0,UNIQUE(kind,name));
 CREATE TABLE IF NOT EXISTS attempts(id INTEGER PRIMARY KEY,exam INTEGER REFERENCES records ON DELETE CASCADE,student INTEGER,date TEXT,marks REAL,maximum REAL,result TEXT);
 CREATE TABLE IF NOT EXISTS payments(id INTEGER PRIMARY KEY AUTOINCREMENT,student INTEGER,fee INTEGER,amount INTEGER,paidOn TEXT,method TEXT,reference TEXT,studentName TEXT,admission TEXT,college TEXT,title TEXT,balance INTEGER,request TEXT UNIQUE);
 CREATE INDEX IF NOT EXISTS payment_account ON payments(student,fee);
 CREATE TABLE IF NOT EXISTS activity(id INTEGER PRIMARY KEY AUTOINCREMENT,actor INTEGER,action TEXT,detail TEXT,stamp INTEGER);
 INSERT OR IGNORE INTO academics(kind,name) SELECT 'Batch',batch FROM users WHERE batch!='';
 INSERT OR IGNORE INTO academics(kind,name) SELECT 'Subject',title FROM records WHERE kind='Exams';
 INSERT INTO payments(student,fee,amount,method,studentName,admission,college,title,balance)
 SELECT r.student,r.id,r.paid,'Opening balance',u.name,u.admissionNumber,c.college,r.title,r.total-r.paid FROM records r JOIN users u ON u.id=r.student LEFT JOIN colleges c ON c.id=u.collegeId
 WHERE r.kind='Fees' AND r.paid>0 AND NOT EXISTS(SELECT 1 FROM payments WHERE fee=r.id);
 UPDATE records SET backlog=1 WHERE kind='Exams' AND result='Failed';
 `);
  function atomic(fn) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const out = fn();
      db.exec("COMMIT");
      return out;
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
  function log(actor, action, detail) {
    run(
      "INSERT INTO activity(actor,action,detail,stamp) VALUES(?,?,?,?)",
      actor,
      action,
      detail,
      Date.now(),
    );
  }
  function revoke() {
    run(
      "DELETE FROM sessions WHERE user IN (SELECT id FROM profiles WHERE expired=1 OR life IN ('Suspended','Discontinued'))",
    );
  }
  function payment(
    fee,
    amount,
    paidOn,
    method,
    reference = "",
    request = null,
  ) {
    const f = one(
      "SELECT r.*,p.name,p.admissionNumber,p.college FROM records r JOIN profiles p ON p.id=r.student WHERE r.id=? AND r.kind='Fees'",
      fee,
    );
    check(
      f &&
        Number.isSafeInteger(amount) &&
        amount !== 0 &&
        f.paid + amount >= 0 &&
        f.paid + amount <= f.total,
      "Check the payment amount and balance.",
    );
    check(
      validDate(paidOn) && paidOn <= today(),
      "Enter a payment date no later than today.",
    );
    if (request)
      check(
        !one("SELECT id FROM payments WHERE request=?", request),
        "This transaction was already recorded.",
      );
    run("UPDATE records SET paid=paid+? WHERE id=?", amount, fee);
    return run(
      "INSERT INTO payments(student,fee,amount,paidOn,method,reference,studentName,admission,college,title,balance,request) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
      f.student,
      fee,
      amount,
      paidOn,
      method,
      reference,
      f.name,
      f.admissionNumber,
      f.college,
      f.title,
      f.total - f.paid - amount,
      request,
    ).lastInsertRowid;
  }
  function record({ args, id, fee, exam, b, str, actor }) {
    return atomic(() => {
      const old = id ? one("SELECT * FROM records WHERE id=?", id) : null;
      if (id)
        check(
          old && old.kind === args[1],
          "Record changed. Refresh and try again.",
        );
      const requested = args[6];
      if (fee) {
        check(
          !old || old.student === args[0],
          "A fee cannot be transferred to another student.",
        );
        args[6] = old?.paid || 0;
        if (old && b.paid === undefined)
          check(
            old.paid <= args[5],
            "Total cannot be lower than the payments already recorded.",
          );
      }
      if (exam) {
        check(
          !old || old.student === args[0],
          "An exam cannot be transferred to another student.",
        );
        const semester = str("semester");
        for (const [kind, name] of [
          ["Subject", args[2]],
          ["Semester", semester],
        ])
          if (name) {
            const entry = one(
              "SELECT * FROM academics WHERE kind=? AND name=?",
              kind,
              name,
            );
            check(
              !entry?.archived ||
                name === (kind === "Subject" ? old?.title : old?.semester),
              kind + " is archived.",
            );
            run(
              "INSERT OR IGNORE INTO academics(kind,name) VALUES(?,?)",
              kind,
              name,
            );
          }
        args.push(
          semester,
          Number(
            args[8] === "Failed" || (old?.backlog && args[8] !== "Passed"),
          ),
        );
      } else args.push("", 0);
      const cols =
        "student,kind,title,date,details,total,paid,time,result,marks,maximum,collegeId,semester,backlog";
      if (id)
        run(
          "UPDATE records SET " +
            cols
              .split(",")
              .map((x) => x + "=?")
              .join(",") +
            " WHERE id=?",
          ...args,
          id,
        );
      else
        id = run(
          "INSERT INTO records(" +
            cols +
            ") VALUES(" +
            args.map(() => "?").join(",") +
            ")",
          ...args,
        ).lastInsertRowid;
      if (fee && b.paid !== undefined && requested !== args[6]) {
        const delta = requested - args[6];
        const pid = payment(
          id,
          delta,
          str("paidOn") || today(),
          delta < 0 ? "Adjustment" : str("method") || "Recorded",
          str("reference"),
        );
        log(actor, "Payment #" + pid, "Fee #" + id + " · INR " + delta / 100);
      }
      log(
        actor,
        (old ? "Edited " : "Created ") + args[1],
        "#" + id + " · " + args[2],
      );
      revoke();
    });
  }
  function data(session) {
    const admin = session.role === "admin";
    return {
      payments: all(
        "SELECT * FROM payments WHERE ? OR student=? ORDER BY id DESC",
        Number(admin),
        session.id,
      ),
      attempts: all(
        "SELECT * FROM attempts WHERE ? OR student=? ORDER BY id DESC",
        Number(admin),
        session.id,
      ),
      academics: admin
        ? all("SELECT * FROM academics ORDER BY kind,name")
        : undefined,
    };
  }
  function validateImport(rows) {
    check(
      Array.isArray(rows) && rows.length > 0 && rows.length <= 500,
      "Import 1 to 500 students per file.",
    );
    const errors = [],
      seen = new Set(),
      ready = [];
    rows.forEach((row, i) => {
      try {
        const get = (k) => String(row[k] ?? "").trim();
        const phone = mobile(get("phone")),
          email = get("email").toLowerCase() || null,
          name = get("name"),
          course = get("course"),
          batch = get("batch"),
          admission = get("admissionNumber");
        const college = one(
          "SELECT * FROM colleges WHERE college=? AND university=? AND archived=0 AND universityArchived=0",
          get("college"),
          get("university"),
        );
        check(
          college,
          "Unknown or archived college and university combination",
        );
        check(
          name &&
            course &&
            [name, course, batch, admission, get("studyGroup")].every(
              (v) => v.length <= 150,
            ),
          "Check name, course and field lengths",
        );
        check(
          !email || /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email),
          "Invalid recovery email",
        );
        check(
          !one("SELECT id FROM users WHERE phone=? OR email=?", phone, email),
          "Existing mobile or email",
        );
        check(
          !one(
            "SELECT id FROM academics WHERE kind='Batch' AND name=? AND archived=1",
            batch,
          ),
          "Archived batch",
        );
        check(
          !admission ||
            !one(
              "SELECT id FROM users WHERE collegeId=? AND admissionNumber=? COLLATE NOCASE",
              college.id,
              admission,
            ),
          "Admission number already used",
        );
        const admitted = get("admitted") || today();
        check(
          validDate(admitted) && admitted <= today(),
          "Invalid admission date",
        );
        for (const v of [
          phone,
          email,
          admission && college.id + ":" + admission.toLowerCase(),
        ].filter(Boolean)) {
          check(
            !seen.has(v),
            "Duplicate mobile, email or admission number in file",
          );
          seen.add(v);
        }
        ready.push([
          name,
          phone,
          college.id,
          course,
          admission,
          batch,
          get("studyGroup"),
          email,
          admitted,
        ]);
      } catch (e) {
        errors.push(
          "Row " + (i + 2) + " · " + (e.safe ? e.message : "Invalid values"),
        );
      }
    });
    return { ready, errors };
  }
  async function action(a, b, id, str, actor) {
    if (a === "logs")
      return {
        logs: all(
          "SELECT * FROM activity WHERE id<? ORDER BY id DESC LIMIT 100",
          id || Number.MAX_SAFE_INTEGER,
        ),
      };
    if (a === "previewImport" || a === "register") {
      const rows = await require("./reports").readImport(b, check);
      const { ready, errors } = validateImport(rows);
      if (a === "previewImport" || errors.length)
        return {
          count: ready.length,
          errors,
          preview: ready.slice(0, 5).map((x) => x[0]),
        };
      return atomic(() => {
        const ids = [];
        for (const row of ready) {
          const uid = run(
            "INSERT INTO users(name,phone,collegeId,course,admissionNumber,batch,studyGroup,email,admitted,role,certificate) VALUES(?,?,?,?,?,?,?,?,?,'student','')",
            ...row,
          ).lastInsertRowid;
          if (row[5])
            run(
              "INSERT OR IGNORE INTO academics(kind,name) VALUES('Batch',?)",
              row[5],
            );
          ids.push(uid);
        }
        log(
          actor,
          "Bulk registration",
          ids.length + " students · #" + ids[0] + " to #" + ids.at(-1),
        );
        return { ids };
      });
    }
    if (
      ![
        "plan",
        "manageCollege",
        "academic",
        "review",
        "payment",
        "lifecycle",
        "retake",
      ].includes(a)
    )
      return;
    return atomic(() => {
      let summary = "",
        out = {};
      if (a === "manageCollege") {
        const c = one("SELECT * FROM colleges WHERE id=?", id);
        check(c);
        const uni = b.level === "University",
          archive = b.mode === "archive",
          restore = b.mode === "restore";
        const name = str("name").replace(/\s+/g, " ");
        const old = uni ? c.university : c.college;
        if (archive || restore) {
          if (uni)
            run(
              "UPDATE colleges SET universityArchived=? WHERE university=?",
              +archive,
              c.university,
            );
          else run("UPDATE colleges SET archived=? WHERE id=?", +archive, id);
        } else {
          check(name && name.length <= 150, "Enter an institution name.");
          if (uni) {
            check(
              name.toLowerCase() === old.toLowerCase() ||
                !one("SELECT id FROM colleges WHERE university=?", name),
              "University already exists.",
            );
            run(
              "UPDATE colleges SET university=? WHERE university=?",
              name,
              old,
            );
          } else {
            const destination = one(
              "SELECT university,universityArchived FROM colleges WHERE university=?",
              str("university") || c.university,
            );
            check(
              destination &&
                (!destination.universityArchived ||
                  destination.university === c.university),
              "Choose an active university.",
            );
            check(
              !one(
                "SELECT id FROM colleges WHERE university=? AND college=? AND id<>?",
                destination.university,
                name,
                id,
              ),
              "College already exists.",
            );
            run(
              "UPDATE colleges SET college=?,university=?,universityArchived=? WHERE id=?",
              name,
              destination.university,
              destination.universityArchived,
              id,
            );
            if (c.university !== destination.university)
              log(
                actor,
                "College affiliation",
                old + " · " + c.university + " → " + destination.university,
              );
          }
        }
        summary =
          old + " → " + (archive ? "Archived" : restore ? "Restored" : name);
      }
      if (a === "academic") {
        const k = str("type"),
          name = str("name"),
          old = one("SELECT * FROM academics WHERE id=?", id);
        check(
          ["Semester", "Subject", "Batch"].includes(k) &&
            (!id || old?.kind === k),
        );
        if (id && ["archive", "restore"].includes(b.mode)) {
          run(
            "UPDATE academics SET archived=? WHERE id=?",
            Number(b.mode === "archive"),
            id,
          );
          summary = k + " " + old.name + " · " + b.mode;
        } else {
          check(
            name &&
              name.length <= 120 &&
              !one(
                "SELECT id FROM academics WHERE kind=? AND name=? AND id<>?",
                k,
                name,
                id,
              ),
            "Enter a unique name.",
          );
          if (id) {
            run("UPDATE academics SET name=? WHERE id=?", name, id);
            if (k === "Batch")
              run(
                "UPDATE users SET batch=? WHERE batch=? COLLATE NOCASE",
                name,
                old.name,
              );
            else
              run(
                "UPDATE records SET " +
                  (k === "Subject" ? "title" : "semester") +
                  "=? WHERE kind='Exams' AND " +
                  (k === "Subject" ? "title" : "semester") +
                  "=? COLLATE NOCASE",
                name,
                old.name,
              );
          } else run("INSERT INTO academics(kind,name) VALUES(?,?)", k, name);
          summary = k + " · " + (old ? old.name + " → " : "") + name;
        }
      }
      if (a === "review") {
        if (one("SELECT id FROM documents WHERE id=? AND kind='aadhaar'", id)) {
          check(
            str("decision") !== "Approved" || b.checkedMask === "yes",
            "Verify the first eight digits are hidden.",
          );
          check(
            !/\d{4}[ -]?\d{4}[ -]?\d{4}/.test(str("feedback")),
            "Do not include ID numbers in feedback.",
          );
        }
        const decision = str("decision"),
          note = str("feedback");
        check(
          ["Approved", "Rejected", "Resubmit"].includes(decision) &&
            (decision === "Approved" || note),
          "Include a reason for rejection or resubmission.",
        );
        check(
          run(
            "UPDATE documents SET review=?,feedback=?,reviewed=? WHERE id=? AND updated=?",
            decision,
            note,
            Date.now(),
            id,
            Number(b.version),
          ).changes,
          "Document changed. Refresh before reviewing.",
        );
        summary = "Document #" + id + " · " + decision;
      }
      if (a === "lifecycle") {
        const next = str("life");
        const old = one(
          "SELECT * FROM profiles WHERE id=? AND role='student'",
          id,
        );
        check(
          old &&
            ["Active", "Suspended", "Completed", "Discontinued"].includes(
              next,
            ) &&
            !old.expired,
          "Expiry is determined by fees, exams and certificate receipt.",
        );
        run("UPDATE users SET life=? WHERE id=?", next, id);
        summary =
          "Student #" +
          id +
          " · " +
          old.life +
          " → " +
          next +
          " · " +
          str("reason");
      }
      if (a === "plan") {
        const student = Number(b.student),
          count = Number(b.count),
          start = str("date"),
          amount = Math.round(Number(b.amount) * 100),
          name = str("title");
        check(
          one("SELECT id FROM users WHERE role='student' AND id=?", student) &&
            Number.isInteger(count) &&
            count >= 2 &&
            count <= 24 &&
            name &&
            validDate(start) &&
            start < "9997-01-01" &&
            Number.isSafeInteger(amount) &&
            amount >= count &&
            amount < 1e11,
          "Check student, first due date, amount and number of instalments.",
        );
        const [year, month, day] = start.split("-").map(Number);
        check(
          year >= 1900 &&
            !one(
              "SELECT id FROM records WHERE student=? AND kind='Fees' AND title=? AND date=?",
              student,
              name + " (1/" + count + ")",
              start,
            ),
          "Check the date or duplicate instalment plan.",
        );
        for (let i = 0; i < count; i++) {
          const last = new Date(Date.UTC(year, month + i, 0)).getUTCDate();
          const date = new Date(
            Date.UTC(year, month - 1 + i, Math.min(day, last)),
          )
            .toISOString()
            .slice(0, 10);
          const total =
            Math.floor(amount / count) + (i < amount % count ? 1 : 0);
          run(
            "INSERT INTO records(student,kind,title,date,total,paid,details) VALUES(?,'Fees',?,?,?,0,'Monthly instalment')",
            student,
            name + " (" + (i + 1) + "/" + count + ")",
            date,
            total,
          );
        }
        summary =
          "Student #" +
          student +
          " · " +
          count +
          " instalments · INR " +
          amount / 100;
      }
      if (a === "payment") {
        const amount = Math.round(Number(b.amount) * 100);
        check(
          amount > 0 &&
            /^\d+(\.\d{1,2})?$/.test(str("amount")) &&
            ["Cash", "UPI", "Bank transfer", "Card", "Other"].includes(
              str("method"),
            ) &&
            str("request"),
          "Enter a positive amount with at most two decimals.",
        );
        out.receipt = payment(
          id,
          amount,
          str("paidOn"),
          str("method"),
          str("reference"),
          str("request"),
        );
        summary =
          "Receipt #" +
          out.receipt +
          " · Fee #" +
          id +
          " · INR " +
          amount / 100;
      }
      if (a === "retake") {
        const exam = one(
          "SELECT * FROM records WHERE kind='Exams' AND id=?",
          id,
        );
        check(
          exam?.result === "Failed" &&
            validDate(str("date")) &&
            str("date") >= exam.date &&
            /^([01]\d|2[0-3]):[0-5]\d$/.test(str("time")),
          "Check the failed exam and retake date.",
        );
        run(
          "INSERT INTO attempts(exam,student,date,marks,maximum,result) VALUES(?,?,?,?,?,?)",
          id,
          exam.student,
          exam.date,
          exam.marks,
          exam.maximum,
          exam.result,
        );
        run(
          "UPDATE records SET result='Pending',backlog=1,marks=0,date=?,time=?,details=? WHERE id=?",
          str("date"),
          str("time"),
          str("details"),
          id,
        );
        summary = "Exam #" + id + " · Retake " + str("date");
      }
      log(actor, a, summary);
      revoke();
      return out;
    });
  }
  return { record, log, action, data, revoke };
}
module.exports = { install, today, validDate };
