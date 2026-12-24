const Excel = require("exceljs"),
  PDF = require("pdfkit"),
  { parse } = require("csv-parse/sync");
const columns = [
  "name",
  "phone",
  "university",
  "college",
  "course",
  "admissionNumber",
  "batch",
  "studyGroup",
  "email",
  "admitted",
];
async function readImport(b, check) {
  const buf = Buffer.from(String(b.file || ""), "base64");
  check(
    buf.length && buf.length <= 2 * 1024 * 1024,
    "Choose a CSV or XLSX under 2 MB.",
  );
  let rows = [];
  try {
    if (b.format === "xlsx") {
      const archive = await require("unzipper").Open.buffer(buf);
      check(
        archive.files.reduce((sum, x) => sum + x.uncompressedSize, 0) <
          16000000,
        "Workbook is too large.",
      );
      const book = new Excel.Workbook();
      await book.xlsx.load(buf);
      const sheet = book.worksheets[0];
      check(
        sheet.rowCount <= 501 && sheet.columnCount <= 20,
        "Use up to 500 students and 20 columns.",
      );
      sheet.eachRow((row) => {
        const values = [];
        row.eachCell({ includeEmpty: true }, (cell) => {
          check(!cell.formula, "Use plain values instead of formulas.");
          values.push(
            cell.value instanceof Date
              ? cell.value.toISOString().slice(0, 10)
              : cell.text.trim(),
          );
        });
        rows.push(values);
      });
    } else {
      check(b.format === "csv", "Expected XLSX or CSV.");
      rows = parse(buf, {
        bom: true,
        skip_empty_lines: true,
        trim: true,
        relax_column_count: true,
      });
    }
  } catch (e) {
    if (e.safe) throw e;
    check(false, "Unable to read file. Use the template with plain values.");
  }
  const headers = (rows.shift() || []).map((x) =>
    columns.find(
      (c) => c.toLowerCase() === x.toLowerCase().replace(/[ _-]/g, ""),
    ),
  );
  check(
    columns.slice(0, 5).every((k) => headers.includes(k)) &&
      !headers.includes(undefined) &&
      new Set(headers).size === headers.length,
    "Use the template headers. Name, phone, university, college and course are required.",
  );
  return rows.map((row) => {
    check(
      row.length <= headers.length,
      "Extra values in a row. Check commas and quotes.",
    );
    return Object.fromEntries(headers.map((k, i) => [k, row[i] || ""]));
  });
}
async function workbook(r, name, tables) {
  const book = new Excel.Workbook();
  for (const [tab, head, rows] of tables) {
    const sheet = book.addWorksheet(tab, {
      views: [{ state: "frozen", ySplit: 1 }],
    });
    sheet.columns = head.map((h, i) => ({
      header: h,
      width: Math.min(
        45,
        Math.max(
          16,
          h.length + 4,
          ...rows.slice(0, 200).map((row) => String(row[i] ?? "").length + 3),
        ),
      ),
      style: { numFmt: name === "Template" ? "@" : "General" },
    }));
    sheet.addRows(rows);
    const header = sheet.getRow(1);
    header.height = 23;
    header.font = { bold: true, color: { argb: "FFFFFFFF" } };
    header.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF08635F" },
    };
    sheet.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: 1, column: head.length },
    };
  }
  r.attachment("BRDES-" + name + ".xlsx").send(
    Buffer.from(await book.xlsx.writeBuffer()),
  );
}
function pdf(r, name, title, sections) {
  const doc = new PDF({ size: "A4", margin: 42, info: { Title: title } });
  const font = "C:/Windows/Fonts/Nirmala.ttc";
  if (require("node:fs").existsSync(font)) {
    doc.registerFont("Body", font, "NirmalaUI");
    doc.registerFont("Bold", font, "NirmalaUI-Bold");
  } else {
    doc.registerFont("Body", "Helvetica");
    doc.registerFont("Bold", "Helvetica-Bold");
  }
  r.attachment("BRDES-" + name + ".pdf");
  doc.pipe(r);
  function heading() {
    doc.rect(0, 0, 596, 79).fill("#064f50");
    doc
      .fillColor("#ffdc91")
      .font("Bold")
      .fontSize(10)
      .text("BRDES   /   OPEN SCHOOL", 42, 18);
    doc.fillColor("white").fontSize(18).text(title, 42, 38);
    doc.y = 99;
  }
  heading();
  for (const [label, headers, rows] of sections) {
    const w = 510 / headers.length;
    const section = () => {
      if (doc.y > 715) {
        doc.addPage();
        heading();
      }
      doc
        .font("Bold")
        .fontSize(13)
        .fillColor("#064f50")
        .text(label, 42, doc.y, { width: 510 });
      doc.y += 9;
      const top = doc.y;
      doc.rect(42, top, 510, 24).fill("#d5efea");
      headers.forEach((s, j) =>
        doc
          .fillColor("#124744")
          .fontSize(9)
          .text(s, 47 + j * w, top + 7, { width: w - 9 }),
      );
      doc.y = top + 24;
    };
    section();
    for (const [i, row] of rows.entries()) {
      doc.font("Body").fontSize(10);
      const height = Math.max(
        24,
        ...row.map(
          (v) => doc.heightOfString(String(v ?? "-"), { width: w - 10 }) + 12,
        ),
      );
      if (doc.y + height > 780) {
        doc.addPage();
        heading();
        section();
        doc.font("Body").fontSize(10);
      }
      const y = doc.y;
      if (i % 2 === 0) doc.rect(42, y, 510, height).fill("#f2f7f6");
      row.forEach((v, j) =>
        doc
          .fillColor("#173537")
          .text(String(v ?? "-"), 47 + w * j, y + 6, { width: w - 10 }),
      );
      doc.y = y + height;
    }
    doc.y += 20;
  }
  doc.end();
}
const rupees = (n) => (n / 100).toFixed(2);
async function download({ q, r, user, one, all, check, ops }) {
  const type = q.params.type,
    id = Number(q.params.id);
  if (type === "semester") {
    const record = one(
      "SELECT student,semester FROM records WHERE id=? AND kind='Exams' AND student=? AND result!='Pending'",
      id,
      user.id,
    );
    if (!record) return r.sendStatus(404);
    const exams = all(
      "SELECT * FROM records WHERE student=? AND kind='Exams' AND coalesce(semester,'')=? AND result!='Pending' ORDER BY date,id",
      user.id,
      record.semester || "",
    );
    return pdf(r, "Marks-" + id, "Unofficial marksheet", [
      [
        record.semester || "Semester unassigned",
        ["Student", "Details"],
        [
          ["Name", user.name],
          ["Admission number", user.admissionNumber || "-"],
          ["University", user.university || "-"],
          ["College", user.college || "-"],
          ["Course", user.course || "-"],
        ],
      ],
      [
        "Published results",
        ["Subject", "Exam date", "Marks", "Result"],
        exams.map((x) => [
          x.title,
          x.date,
          x.marks + " / " + x.maximum,
          x.result,
        ]),
      ],
    ]);
  }
  if (type === "receipt") {
    const p = one(
      "SELECT * FROM payments WHERE id=? AND (student=? OR ?)",
      id,
      user.id,
      Number(user.role === "admin"),
    );
    if (!p || !p.paidOn || p.amount <= 0) return r.sendStatus(404);
    return pdf(
      r,
      "Receipt-" + id,
      "Fee receipt  #" + String(id).padStart(6, "0"),
      [
        [
          "Payment received",
          ["Detail", "Value"],
          [
            ["Payment date", p.paidOn],
            ["Student", p.studentName],
            ["Admission number", p.admission || "-"],
            ["College", p.college || "-"],
            ["Fee / instalment", p.title],
            ["Payment method", p.method],
            ["Reference", p.reference || "-"],
            ["Received (INR)", rupees(p.amount)],
            ["Remaining on this fee (INR)", rupees(p.balance)],
          ],
        ],
      ],
    );
  }
  if (user.role !== "admin") return r.sendStatus(403);
  if (type === "template")
    return workbook(r, "Template", [
      ["Students", columns, []],
      [
        "Active colleges",
        ["university", "college"],
        all(
          "SELECT * FROM colleges WHERE archived=0 AND universityArchived=0",
        ).map((c) => [c.university, c.college]),
      ],
    ]);
  check(["xlsx", "pdf"].includes(type));
  const uni = q.query.university || "";
  const profiles = all(
    "SELECT * FROM profiles WHERE role='student' AND (?=0 OR collegeId=?) AND (?='' OR university=?) ORDER BY name",
    id,
    id,
    uni,
    uni,
  );
  const people = new Map(profiles.map((p) => [p.id, p]));
  const payments = all("SELECT * FROM payments ORDER BY id DESC").filter(
    (p) => people.has(p.student) || (!id && !uni),
  );
  const exams = all("SELECT * FROM records WHERE kind='Exams'").filter((x) =>
    people.has(x.student),
  );
  const status = (p) => (p.expired ? "Expired" : p.life);
  const students = profiles.map((p) => [
    p.name,
    p.admissionNumber,
    status(p),
    p.college,
    rupees(p.balance),
  ]);
  const tx = payments.map((p) => [
    p.id,
    p.paidOn || "Undated",
    p.studentName,
    p.title,
    rupees(p.amount),
  ]);
  const marks = exams.map((x) => [
    people.get(x.student).name,
    x.semester,
    x.title,
    x.result,
    x.result === "Pending" ? "-" : x.marks + "/" + x.maximum,
  ]);
  const months = new Map();
  function month(d) {
    const m = d?.slice(0, 7) || "Undated";
    if (!months.has(m)) months.set(m, [m, 0, 0]);
    return months.get(m);
  }
  for (const p of profiles) month(p.admitted)[1]++;
  for (const p of payments) month(p.paidOn)[2] += p.amount;
  const monthly = [...months.values()]
    .sort()
    .map(([m, n, v]) => [m, n, rupees(v)]);
  const institutions = all("SELECT * FROM colleges")
    .filter((c) => (!id || id === c.id) && (!uni || uni === c.university))
    .map((c) => {
      const results = exams.filter(
        (x) =>
          people.get(x.student).collegeId === c.id && x.result !== "Pending",
      );
      const passed = results.filter((x) => x.result === "Passed").length;
      return [
        c.university,
        c.college,
        profiles.filter((p) => p.collegeId === c.id).length,
        results.length,
        results.length
          ? Math.round((100 * passed) / results.length) + "%"
          : "-",
      ];
    });
  const sections = [
    ["Monthly trends", ["Month", "Admissions", "Net INR"], monthly],
    [
      "College performance",
      ["University", "College", "Students", "Graded", "Pass rate"],
      institutions,
    ],
    [
      "Students",
      ["Name", "Admission no.", "Status", "College", "Due INR"],
      students,
    ],
    ["Transactions", ["Entry", "Date", "Student", "Fee", "Amount INR"], tx],
    ["Exams", ["Student", "Semester", "Subject", "Result", "Marks"], marks],
  ];
  ops.log(
    user.id,
    "Report export",
    type.toUpperCase() + " · " + profiles.length + " students",
  );
  if (type === "pdf")
    return pdf(r, "Report", "Admissions and collections", sections);
  sections[2][1].push("University", "Batch", "Course", "Group", "Admitted");
  profiles.forEach((p, i) =>
    students[i].push(p.university, p.batch, p.course, p.studyGroup, p.admitted),
  );
  sections[3][1].push("Method", "Reference");
  payments.forEach((p, i) => tx[i].push(p.method, p.reference));
  for (const i of [0, 2, 3])
    for (const row of sections[i][2])
      row[i === 0 ? 2 : 4] = Number(row[i === 0 ? 2 : 4]);
  return workbook(r, "Report", sections);
}
module.exports = { download, readImport };
