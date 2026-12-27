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
const logo = require("node:path").join(__dirname, "public", "logo.png");
const school = "Bhanodaya Rural Development and Educational Society";
const teal = "#075957",
  dark = "#073d40",
  gold = "#ecc36a",
  ink = "#193f43",
  muted = "#506c70",
  mint = "#edf7f4";
const formattedDate = (d) =>
  new Date(d + "T12:00:00Z").toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
const printed = () =>
  new Date().toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
const cash = (n) =>
  "INR " +
  (n / 100).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
function pdf(r, name, title, sections, options = {}) {
  const doc = new PDF({
    size: "A4",
    margin: 0,
    info: { Title: title, Author: "BRDES Open School" },
  });
  const font = "C:/Windows/Fonts/Nirmala.ttc";
  if (!process.env.RENDER && require("node:fs").existsSync(font)) {
    doc.registerFont("Body", font, "NirmalaUI");
    doc.registerFont("Bold", font, "NirmalaUI-Bold");
  } else {
    for (const [label, weight] of [["Body", "400Regular"], ["Bold", "700Bold"]]) {
      doc.registerFont(label, require.resolve(
        `@expo-google-fonts/noto-sans-telugu/${weight}/NotoSansTelugu_${weight}.ttf`,
      ));
    }
  }
  r.attachment("BRDES-" + name + ".pdf");
  doc.pipe(r);
  const x = 36,
    w = doc.page.width - 72,
    bottom = 776;
  let page = 0,
    y = 0;
  const text = (
    value,
    left,
    top,
    width,
    size = 10,
    color = ink,
    bold = false,
    align = "left",
  ) => {
    doc
      .font(bold ? "Bold" : "Body")
      .fontSize(size)
      .fillColor(color)
      .text(String(value ?? "-"), left, top, { width, align, lineGap: 1 });
  };
  const height = (value, width, size = 10, bold = false) =>
    doc
      .font(bold ? "Bold" : "Body")
      .fontSize(size)
      .heightOfString(String(value ?? "-"), { width, lineGap: 1 });
  const rule = (top, color = "#d5e5e3") => doc.rect(x, top, w, 0.8).fill(color);
  const dateStamp = printed();
  function heading() {
    if (page++) doc.addPage();
    doc.rect(0, 0, doc.page.width, 100).fill(dark);
    doc.rect(0, 100, doc.page.width, 3).fill(gold);
    doc
      .save()
      .circle(68, 50, 32)
      .clip()
      .image(logo, 68 - 32 * 1.84, 18, { width: 64 * 1.84 })
      .restore();
    text("BRDES Open School", 114, 24, 295, 19, "white", true);
    text(school, 114, 55, 310, 9, "#c4e6df");
    text(
      options.receipt ? "RECEIPT NO." : "GENERATED",
      405,
      30,
      154,
      9,
      gold,
      true,
      "right",
    );
    text(
      options.receipt
        ? "#" + String(options.receipt.id).padStart(6, "0")
        : dateStamp,
      405,
      48,
      154,
      13,
      "white",
      true,
      "right",
    );
    rule(793);
    text("BRDES Open School   /   Confidential", x, 804, 270, 9, muted);
    text(
      dateStamp + "    |    Page " + page,
      310,
      804,
      249,
      9,
      muted,
      false,
      "right",
    );
    text(title, x, 121, w, 21, dark, true);
    y = 160;
  }
  function highlights(items) {
    const slot = w / items.length;
    doc.roundedRect(x, y, w, 68, 9).fill(teal);
    items.forEach(([label, value], i) => {
      const left = x + i * slot + 15;
      if (i) doc.rect(left - 15, y + 13, 0.7, 42).fill("#649b95");
      text(label, left, y + 10, slot - 25, 9, "#c3ebe4", true);
      let size = 17;
      while (
        size > 9 &&
        doc.font("Bold").fontSize(size).widthOfString(value) > slot - 25
      )
        size--;
      text(value, left, y + 26, slot - 25, size, i ? "white" : "#ffe3a1", true);
    });
    y += 87;
  }
  function section(label, headers, rows) {
    const widths = {
      "Monthly trends": [0.38, 0.29, 0.33],
      "College performance": [0.3, 0.3, 0.13, 0.12, 0.15],
      Students: [0.22, 0.18, 0.16, 0.26, 0.18],
      Transactions: [0.1, 0.18, 0.24, 0.28, 0.2],
      Exams: [0.25, 0.18, 0.26, 0.16, 0.15],
      "Published results": [0.36, 0.24, 0.2, 0.2],
    }[label] || [0.32, 0.68];
    const widthsUsed = headers.length === 2 ? [0.32, 0.68] : widths;
    const amount = (j) => headers[j]?.includes("INR");
    function rowHeight(values, head = false) {
      return Math.max(
        options.receipt ? 35 : 25,
        ...values.map(
          (v, j) =>
            height(
              v,
              w * widthsUsed[j] - 16,
              head ? 9 : options.receipt ? 11 : 10,
              head || (headers.length === 2 && j === 0),
            ) + 12,
        ),
      );
    }
    function row(values, i, head = false) {
      const h = rowHeight(values, head);
      if (!head && y + h > bottom) {
        heading();
        start(true);
      }
      doc.rect(x, y, w, h).fill(head ? teal : i % 2 ? "white" : mint);
      let left = x;
      values.forEach((value, j) => {
        const width = w * widthsUsed[j];
        text(
          value,
          left + 8,
          y + (options.receipt ? 9 : 5),
          width - 16,
          head ? 9 : options.receipt ? 11 : 10,
          head ? "white" : headers.length === 2 && j === 0 ? teal : ink,
          head || (headers.length === 2 && j === 0),
          amount(j) ? "right" : "left",
        );
        left += width;
      });
      y += h;
    }
    function start(continued) {
      const headingText = label + (continued ? " (continued)" : "");
      const h = height(headingText, w - 12, 13, true);
      const firstHeight = rows.length ? rowHeight(rows[0]) : 32;
      if (
        !continued &&
        y +
          h +
          9 +
          (options.receipt ? 0 : rowHeight(headers, true)) +
          firstHeight >
          bottom
      )
        heading();
      doc.rect(x, y + 4, 3, 14).fill("#d6a23b");
      text(headingText, x + 11, y, w - 12, 13, dark, true);
      y += h + 9;
      if (!options.receipt) row(headers, 0, true);
    }
    start(false);
    rows.forEach((values, i) =>
      row(
        values.map((value, j) =>
          amount(j)
            ? Number(value).toLocaleString("en-IN", {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })
            : value,
        ),
        i,
      ),
    );
    if (!rows.length) {
      text("No records for this selection.", x + 8, y + 7, w - 16, 10, muted);
      y += 32;
    }
    rule(y);
    y += 20;
  }
  heading();
  if (options.receipt) {
    const p = options.receipt;
    highlights([
      ["AMOUNT RECEIVED", cash(p.amount)],
      ["FEE BALANCE AFTER PAYMENT", cash(p.balance)],
    ]);
  } else if (options.scope) {
    text(options.scope, x, y, w, 10, muted);
    y += height(options.scope, w) + 16;
    highlights(options.totals);
  }
  for (const args of sections) section(...args);
  if (options.receipt) {
    if (y + 64 > bottom) heading();
    doc.roundedRect(x, y, w, 60, 7).fill("#fcf6e7");
    text("Payment recorded", x + 14, y + 9, w - 28, 11, dark, true);
    text(
      "Keep this receipt for your records. Quote the receipt number for any payment enquiry.",
      x + 14,
      y + 29,
      w - 28,
      10,
      ink,
    );
  }
  doc.end();
}
async function reportWorkbook(r, tables, scope) {
  const book = new Excel.Workbook();
  book.creator = "BRDES Open School";
  const seal = book.addImage({ filename: logo, extension: "png" });
  const fill = (color) => ({
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF" + color },
  });
  for (const [tab, head, rows] of tables) {
    const sheet = book.addWorksheet(tab, {
      properties: { tabColor: { argb: "FF075957" } },
      views: [{ state: "frozen", ySplit: 4, showGridLines: false }],
      pageSetup: {
        paperSize: 9,
        orientation: head.length > 5 ? "landscape" : "portrait",
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
        printTitlesRow: "1:4",
      },
    });
    sheet.headerFooter.oddFooter =
      "&LBRDES Open School  |  Confidential&RPage &P of &N";
    sheet.columns = head.map((label, i) => ({
      width: Math.min(
        42,
        Math.max(
          i === 0 ? 21 : 16,
          label.length + 5,
          ...rows.slice(0, 150).map((row) => String(row[i] ?? "").length + 3),
        ),
      ),
    }));
    sheet.mergeCells("A1:A3");
    sheet.addImage(seal, {
      tl: { col: 0.1, row: 0.15 },
      ext: { width: 126, height: 73 },
      editAs: "oneCell",
    });
    const banner = [
      "BRDES Open School   /   " + tab,
      school,
      scope + "    |    " + printed(),
    ];
    banner.forEach((label, i) => {
      sheet.mergeCells(i + 1, 2, i + 1, head.length);
      const cell = sheet.getCell(i + 1, 2);
      cell.value = label;
      cell.font = {
        name: "Calibri",
        bold: i === 0,
        size: i === 0 ? 15 : 10,
        color: { argb: i === 1 ? "FFFFDF94" : "FFFFFFFF" },
      };
      cell.alignment = { vertical: "middle", indent: 1, wrapText: true };
      cell.fill = fill("073D40");
      sheet.getRow(i + 1).height =
        i === 0
          ? 29
          : i === 1
            ? 23
            : Math.max(24, Math.ceil(label.length / 40) * 15);
    });
    const header = sheet.getRow(4);
    header.values = head;
    header.height = 25;
    header.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
      cell.fill = fill("075957");
      cell.alignment = { vertical: "middle", indent: 1, horizontal: "left" };
      cell.border = { top: { style: "medium", color: { argb: "FFECC36A" } } };
    });
    sheet.autoFilter = {
      from: { row: 4, column: 1 },
      to: { row: 4, column: head.length },
    };
    rows.forEach((values, i) => {
      const row = sheet.addRow(values);
      row.height = Math.max(
        23,
        ...values.map(
          (v, j) =>
            Math.ceil(
              String(v ?? "").length / (sheet.getColumn(j + 1).width - 3),
            ) *
              16 +
            6,
        ),
      );
      row.eachCell({ includeEmpty: true }, (cell, j) => {
        cell.fill = fill(i % 2 ? "FFFFFF" : "EDF7F4");
        cell.font = { name: "Calibri", size: 11, color: { argb: "FF193F43" } };
        cell.alignment = {
          vertical: "middle",
          wrapText: true,
          indent: 1,
          horizontal: typeof cell.value === "number" ? "right" : "left",
        };
        if (head[j - 1].includes("INR"))
          cell.numFmt = "#,##0.00;[Red](#,##0.00);0.00";
      });
    });
  }
  r.attachment("BRDES-Report.xlsx").send(
    Buffer.from(await book.xlsx.writeBuffer()),
  );
}
const rupees = (n) => (n / 100).toFixed(2);
async function download({ q, r, user, one, all, check, ops, persist }) {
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
      "Fee payment receipt",
      [
        [
          "Student details",
          ["Detail", "Value"],
          [
            ["Student name", p.studentName],
            ["Admission number", p.admission || "-"],
            ["College", p.college || "-"],
          ],
        ],
        [
          "Transaction details",
          ["Detail", "Value"],
          [
            ["Payment date", formattedDate(p.paidOn)],
            ["Fee / instalment", p.title],
            ["Payment method", p.method],
            ["Reference", p.reference || "-"],
          ],
        ],
      ],
      { receipt: p },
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
  const { from = "", to = "" } = q.query;
  const valid = (d) =>
    !d ||
    (typeof d === "string" &&
      /^\d{4}-\d\d-\d\d$/.test(d) &&
      Number.isFinite(Date.parse(d)) &&
      new Date(d).toISOString().slice(0, 10) === d);
  check(
    valid(from) && valid(to) && (!from || !to || from <= to),
    "Invalid report dates.",
  );
  const within = (d) =>
    (!from && !to) || (d && (!from || d >= from) && (!to || d <= to));
  const period =
    from && to
      ? formattedDate(from) + " - " + formattedDate(to)
      : from
        ? "From " + formattedDate(from)
        : to
          ? "Through " + formattedDate(to)
          : "All dates";
  const institution = id
    ? one("SELECT college,university FROM colleges WHERE id=?", id)
    : null;
  const scope = [
    institution?.college || "All colleges",
    uni || institution?.university || "All universities",
    period,
  ].join("  /  ");
  const enrolled = all(
    "SELECT * FROM profiles WHERE role='student' AND (?=0 OR collegeId=?) AND (?='' OR university=?) ORDER BY name",
    id,
    id,
    uni,
    uni,
  );
  const profiles = enrolled.filter((p) => within(p.admitted));
  const people = new Map(enrolled.map((p) => [p.id, p]));
  const payments = all("SELECT * FROM payments ORDER BY id DESC").filter(
    (p) => within(p.paidOn) && (people.has(p.student) || (!id && !uni)),
  );
  const exams = all("SELECT * FROM records WHERE kind='Exams'").filter(
    (x) => people.has(x.student) && within(x.date),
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
  if (persist) await persist();
  if (type === "pdf")
    return pdf(r, "Report", "Admissions and collections", sections, {
      scope,
      totals: [
        ["ADMISSIONS", String(profiles.length)],
        [
          "NET COLLECTIONS",
          cash(payments.reduce((sum, p) => sum + p.amount, 0)),
        ],
        ["EXAM RECORDS", String(exams.length)],
      ],
    });
  sections[2][1].push("University", "Batch", "Course", "Group", "Admitted");
  profiles.forEach((p, i) =>
    students[i].push(p.university, p.batch, p.course, p.studyGroup, p.admitted),
  );
  sections[3][1].push("Method", "Reference");
  payments.forEach((p, i) => tx[i].push(p.method, p.reference));
  for (const i of [0, 2, 3])
    for (const row of sections[i][2])
      row[i === 0 ? 2 : 4] = Number(row[i === 0 ? 2 : 4]);
  return reportWorkbook(r, sections, scope);
}
module.exports = { download, readImport };
