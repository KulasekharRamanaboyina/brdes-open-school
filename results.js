const columns = ["admissionNumber", "phone", "name", "examination", "subject", "marks", "maximum", "result"];
const outcomes = {
  passed: "Passed", pass: "Passed", p: "Passed",
  failed: "Failed", fail: "Failed", f: "Failed",
  absent: "Absent", ab: "Absent",
};
const maxRows = 5000;
function install({ db, one, all, run, check, ops }) {
  // Admins reach every student, staff their PROs' students, PROs their own.
  const reach =
    "role='student' AND (? OR managerId=? OR managerId IN (SELECT id FROM users WHERE role='pro' AND managerId=?))";
  const scope = (u) => [Number(u.role === "admin"), u.id, u.id];
  const student = (u, id) =>
    one("SELECT id,name FROM profiles WHERE id=? AND " + reach, id, ...scope(u));
  function parse(get) {
    const examination = get("examination").replace(/\s+/g, " "),
      subject = get("subject").replace(/\s+/g, " "),
      result = outcomes[get("result").toLowerCase()],
      marks = get("marks"),
      maximum = get("maximum");
    check(
      examination && subject && examination.length <= 100 && subject.length <= 100,
      "Enter the examination and subject (up to 100 characters).",
    );
    check(result, "Result must be Passed, Failed or Absent.");
    check(!marks === !maximum, "Enter both marks and maximum, or leave both empty.");
    const number = /^\d{1,5}(\.\d{1,2})?$/;
    check(
      !marks ||
        (number.test(marks) && number.test(maximum) && +maximum > 0 && +marks <= +maximum),
      "Marks must be between 0 and the maximum.",
    );
    return [examination, subject, marks ? +marks : null, maximum ? +maximum : null, result];
  }
  const save = (id, values, actor) =>
    run(
      `INSERT INTO results(student,examination,subject,marks,maximum,result,updated,actor) VALUES(?,?,?,?,?,?,?,?)
       ON CONFLICT(student,examination,subject) DO UPDATE SET marks=excluded.marks,maximum=excluded.maximum,result=excluded.result,updated=excluded.updated,actor=excluded.actor`,
      id, ...values, Date.now(), actor,
    );
  function validate(rows, u, collegeId) {
    const people = all(
      "SELECT id,name,phone,admissionNumber FROM profiles WHERE collegeId=? AND " + reach,
      collegeId, ...scope(u),
    );
    const byNumber = new Map(people.filter((p) => p.admissionNumber).map((p) => [p.admissionNumber.toLowerCase(), p]));
    const byPhone = new Map(people.map((p) => [p.phone, p]));
    const ready = [], errors = [], unmatched = new Set(), seen = new Set();
    rows.forEach((row, i) => {
      const get = (k) => String(row[k] ?? "").trim();
      // The template lists every student, so untouched rows are simply ignored.
      if (!["examination", "subject", "marks", "maximum", "result"].some(get)) return;
      try {
        const number = get("admissionNumber"), phone = get("phone").replace(/\D/g, "").slice(-10);
        check(number || phone, "Enter an admission number or phone.");
        const found = number ? byNumber.get(number.toLowerCase()) : byPhone.get(phone);
        if (!found) return void unmatched.add(number || phone);
        check(!number || !phone || found.phone === phone, "Admission number and phone belong to different students.");
        const values = parse(get);
        const key = [found.id, values[0], values[1]].join("\n").toLowerCase();
        check(!seen.has(key), "Duplicate examination and subject for this student.");
        seen.add(key);
        ready.push([found.id, values]);
      } catch (e) {
        errors.push("Row " + (i + 2) + " · " + (e.safe ? e.message : "Invalid values"));
      }
    });
    return { ready, errors, unmatched: [...unmatched] };
  }
  async function action(a, b, id, str, u, canEdit) {
    if (a === "results") {
      const who = student(u, id);
      check(who, "Student not found in your list.");
      return {
        student: who,
        results: all(
          "SELECT id,examination,subject,marks,maximum,result FROM results WHERE student=? ORDER BY examination,subject",
          id,
        ),
      };
    }
    if (!canEdit) return;
    if (a === "saveResult") {
      const target = Number(b.student);
      check(student(u, target), "Student not found in your list.");
      const values = parse(str);
      save(target, values, u.id);
      ops.log(u.id, "Saved result", "Student #" + target + " · " + values[0] + " / " + values[1] + " · " + values[4]);
      return {};
    }
    if (a === "deleteResult") {
      const old = one("SELECT * FROM results WHERE id=?", id);
      check(old && student(u, old.student), "Result not found.");
      run("DELETE FROM results WHERE id=?", id);
      ops.log(u.id, "Deleted result", "Student #" + old.student + " · " + old.examination + " / " + old.subject + " · " + old.result);
      return {};
    }
    if (a === "previewResults" || a === "importResults") {
      const collegeId = Number(b.collegeId);
      check(one("SELECT id FROM colleges WHERE id=?", collegeId), "Choose an institution.");
      const rows = await require("./reports").readImport(b, check, {
        columns,
        required: ["examination", "subject", "result"],
        hint: "Use the template headers. Examination, subject and result are required.",
        maxRows,
      });
      check(rows.length <= maxRows, "Import up to " + maxRows + " rows per file.");
      const { ready, errors, unmatched } = validate(rows, u, collegeId);
      const students = new Set(ready.map((x) => x[0])).size;
      if (!ready.length && !errors.length)
        errors.push(unmatched.length
          ? "None of these students are in your list for this institution."
          : "No results found. Fill in the examination, subject and result columns.");
      if (a === "previewResults" || errors.length)
        return { count: ready.length, students, errors: errors.slice(0, 50), unmatched: unmatched.slice(0, 50), skipped: unmatched.length };
      db.exec("BEGIN IMMEDIATE");
      try {
        for (const [who, values] of ready) save(who, values, u.id);
        ops.log(u.id, "Imported results", "College #" + collegeId + " · " + ready.length + " results · " + students + " students");
        db.exec("COMMIT");
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
      return { count: ready.length, students };
    }
  }
  function template(r, u, collegeId) {
    const people = all(
      "SELECT admissionNumber,phone,name FROM profiles WHERE collegeId=? AND " + reach + " ORDER BY name",
      collegeId, ...scope(u),
    );
    return require("./reports").workbook(r, "Results-Template", [
      ["Results", columns, people.map((p) => [p.admissionNumber || "", p.phone, p.name])],
    ]);
  }
  return { action, template };
}
module.exports = install;
