module.exports = function ({ db, one, all, run, check, ops, sealDocument }) {
  db.exec(`
CREATE TABLE IF NOT EXISTS progress(
 student INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 application TEXT, admission TEXT, certification TEXT, note TEXT, updated INTEGER);
CREATE TABLE IF NOT EXISTS issued(
 id INTEGER PRIMARY KEY AUTOINCREMENT,student INTEGER REFERENCES users(id) ON DELETE CASCADE,
 kind TEXT,label TEXT,body BLOB,updated INTEGER);
CREATE TABLE IF NOT EXISTS enquiries(
 id INTEGER PRIMARY KEY AUTOINCREMENT,student INTEGER REFERENCES users(id) ON DELETE CASCADE,
 subject TEXT,message TEXT,created INTEGER,reply TEXT,resolved INTEGER);
`);
  function data(user) {
    const scoped = (sql) =>
      all(
        sql + " WHERE ? OR student=? ORDER BY rowid DESC",
        Number(user.role === "admin"),
        user.id,
      );
    return {
      progress: scoped("SELECT * FROM progress"),
      issued: scoped("SELECT id,student,kind,label,updated FROM issued"),
      enquiries: scoped("SELECT * FROM enquiries"),
    };
  }
  function action(a, b, id, str, user) {
    const now = Date.now();
    if (a === "enquire" && user.role === "student") {
      check(
        str("subject") &&
          str("message") &&
          b.message.length <= 500 &&
          b.subject.length <= 100,
        "Enter a subject (100 characters) and question (500 characters).",
      );
      run(
        "INSERT INTO enquiries(student,subject,message,created) VALUES(?,?,?,?)",
        user.id,
        str("subject"),
        str("message"),
        now,
      );
      return {};
    }
    if (
      user.role !== "admin" ||
      !["track", "issue", "withdraw", "respond"].includes(a)
    )
      return;
    const student = Number(b.student);
    check(
      one("SELECT id FROM users WHERE id=? AND role='student'", student),
      "Student not found",
    );
    if (a === "track") {
      check(
        [
          "Submitted",
          "Under review",
          "Approved",
          "Changes required",
          "Rejected",
        ].includes(str("application")) &&
          [
            "Pending",
            "Processing",
            "Confirmed",
            "Waitlisted",
            "Declined",
          ].includes(str("admission")) &&
          ["Pending", "Processing", "Ready", "Dispatched"].includes(
            str("certification"),
          ),
      );
      run(
        "INSERT OR REPLACE INTO progress VALUES(?,?,?,?,?,?)",
        student,
        str("application"),
        str("admission"),
        str("certification"),
        str("note"),
        now,
      );
    } else if (a === "issue") {
      const bytes = Buffer.from(String(b.file || ""), "base64"),
        kind = str("kind");
      check(
        ["Hall ticket", "Certificate", "Marksheet"].includes(kind) &&
          str("label") &&
          str("label").length <= 100,
        "Choose a category and a title up to 100 characters.",
      );
      check(
        bytes.length <= 5242880 &&
          bytes.subarray(0, 5).toString() === "%PDF-" &&
          bytes.subarray(-1024).includes("%%EOF"),
        "Choose a PDF up to 5 MB.",
      );
      run(
        "INSERT INTO issued(student,kind,label,body,updated) VALUES(?,?,?,?,?)",
        student,
        kind,
        str("label"),
        sealDocument(bytes, student, kind),
        now,
      );
    } else if (a === "withdraw") {
      check(
        run("DELETE FROM issued WHERE id=? AND student=?", id, student).changes,
        "File unavailable.",
      );
    } else {
      check(
        str("reply") &&
          b.reply.length <= 500 &&
          run(
            "UPDATE enquiries SET reply=?,resolved=? WHERE id=? AND student=? AND resolved IS NULL",
            str("reply"),
            now,
            id,
            student,
          ).changes,
        "Enter a reply to an open enquiry.",
      );
    }
    ops.log(
      user.id,
      {
        track: "Status update",
        issue: "Publish " + str("kind"),
        withdraw: "Withdraw file",
        respond: "Answer enquiry",
      }[a],
      "Student #" + student + (id ? " / #" + id : ""),
    );
    return {};
  }
  return { data, action };
};
