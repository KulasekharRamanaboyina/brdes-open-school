function lifeOf(s) {
  return s.expired ? "Expired" : s.life || "Active";
}
function toolbar() {
  if (!admin || state.sample) return "";
  const items = [
    ["manage", "Institutions", "landmark"],
    ["bulk", "Import", "file-up"],
    ["academics", "Academics", "book-open"],
    ["reports", "Reports", "chart-column"],
    ["reviews", "Reviews", "files"],
    [
      "support",
      "Enquiries (" +
        state.enquiries.filter((x) => !x.reply && person(x.student)).length +
        ")",
      "messages-square",
    ],
    ["logs", "Activity", "history"],
    ["communications", "Announcements", "megaphone"],
  ];
  return (
    '<div class="toolstrip">' +
    items.map(([a, label, i]) => btn(a, label, i)).join("") +
    "</div>"
  );
}
const hidden = (k, v) =>
  '<input type="hidden" name="' + k + '" value="' + esc(v) + '">';
const dropdown = (name, label, opts, current) =>
  "<label>" +
  label +
  '<select name="' +
  name +
  '" required>' +
  choices(
    opts.map((x) => [x, x]),
    current,
  ) +
  "</select></label>";
function academicField(name, label, type, value, optional = false) {
  const names = (state.academics || [])
    .filter((a) => a.kind === type && !a.archived)
    .map((a) => a.name);
  return (
    input(name, label, "text", value, optional).replace(
      "<input ",
      '<input list="options-' + name + '" ',
    ) +
    '<datalist id="options-' +
    name +
    '">' +
    names.map((n) => '<option value="' + esc(n) + '"></option>').join("") +
    "</datalist>"
  );
}
function managerRow(title, key, archived) {
  return (
    '<div class="manager-row"><div><b>' +
    esc(title) +
    "</b>" +
    (archived ? pill("Archived", false) : "") +
    "</div>" +
    btn("rename", "Rename", "pencil", key, "tiny") +
    btn(
      archived ? "restore" : "archive",
      archived ? "Restore" : "Archive",
      archived ? "archive-restore" : "archive",
      key,
      "tiny",
    ) +
    "</div>"
  );
}
function directory() {
  const body = universityNames()
    .map((u) => {
      const group = catalogue.colleges.filter((c) => c.university === u);
      return (
        '<section class="directory">' +
        managerRow(
          u,
          "University:" + group[0].id,
          group[0].universityArchived,
        ) +
        group
          .map((c) => managerRow(c.college, "College:" + c.id, c.archived))
          .join("") +
        "</section>"
      );
    })
    .join("");
  popup(
    "Institutions",
    "<p>Rename across linked records. Archiving stops new enrolments and keeps existing students.</p>" +
      btn("institution", "Add college", "plus", "", "quick") +
      body,
  );
}
function academics() {
  const pending = state.records.filter((x) => x.kind === "Exams" && x.backlog);
  const html = ["Semester", "Subject", "Batch"]
    .map(
      (k) =>
        '<section class="directory"><div class="line"><h3>' +
        k +
        "s</h3>" +
        btn("newAcademic", "Add", "plus", k, "link") +
        "</div>" +
        catalogue.academics
          .filter((x) => x.kind === k)
          .map((x) => managerRow(x.name, k + ":" + x.id, x.archived))
          .join("") +
        "</section>",
    )
    .join("");
  popup(
    "Academic management",
    "<p>Names apply across colleges. Archived entries remain on past records.</p>" +
      btn(
        "backlogs",
        "Open backlogs (" + pending.length + ")",
        "book-open",
        "",
        "quick",
      ) +
      html,
  );
}
function changeItem(act, key) {
  const [level, n] = key.split(":"),
    id = Number(n);
  const institution = ["University", "College"].includes(level);
  const x = (institution ? catalogue.colleges : catalogue.academics).find(
    (item) => item.id === id,
  );
  const title = x?.[institution ? level.toLowerCase() : "name"] || "";
  const name =
    act === "rename" && level === "College"
      ? "Edit"
      : act === "newAcademic"
        ? "Add"
        : act[0].toUpperCase() + act.slice(1);
  popup(
    name + " " + level.toLowerCase(),
    hidden("id", id || 0) +
      hidden("level", level) +
      hidden("type", level) +
      hidden("mode", act) +
      (["archive", "restore"].includes(act)
        ? "<p>" + name + " " + esc(title) + "?</p>"
        : input("name", level + " name", "text", title) +
          (level === "College"
            ? dropdown(
                "university",
                "Affiliated university",
                universityNames().filter(
                  (u) =>
                    u === x.university ||
                    catalogue.colleges.some(
                      (c) => c.university === u && !c.universityArchived,
                    ),
                ),
                x.university,
              )
            : "") +
          (id ? "<p>Changes apply to all linked records.</p>" : "")),
    institution ? "manageCollege" : "academic",
    name,
  );
}
function feeTools() {
  return (
    '<div class="fee-tools">' +
    btn("ledger", "Transactions", "history", "", "link") +
    (admin ? btn("plan", "Instalment plan", "calendar-plus", "", "link") : "") +
    "</div>"
  );
}
function ledger(period = false) {
  const transactions = period
    ? dashboardPayments()
    : (state.payments || []).filter(
        (x) =>
          !admin || (!universityFilter && !collegeFilter) || person(x.student),
      );
  popup(
    period ? "Transactions · " + periodLabel() : "Transactions",
    transactions
      .map(
        (x) =>
          '<div class="history-item"><div class="line"><strong>' +
          esc(x.studentName || person(x.student)?.name) +
          "</strong><b>" +
          money(x.amount) +
          "</b></div><p>" +
          esc(x.title || "Payment") +
          " · " +
          esc(x.method) +
          " · " +
          (x.paidOn ? date(x.paidOn) : "Undated") +
          "</p>" +
          receiptLink(x) +
          "</div>",
      )
      .join("") || empty,
  );
}
function receiptLink(p) {
  return p.id && p.paidOn && p.amount > 0
    ? '<a class="file-link" download href="/files/receipt/' +
        p.id +
        '">' +
        icon("download") +
        "Download receipt · PDF #" +
        p.id +
        "</a>"
    : "";
}
function paymentHistory(fee) {
  const payments = (state.payments || []).filter((p) => p.fee === fee.id);
  return (
    (admin && !state.sample && fee.paid < fee.total
      ? btn("pay", "Record payment", "wallet", fee.id, "primary wide")
      : "") +
    "<h4>Payment history</h4>" +
    (payments
      .map(
        (p) =>
          '<div class="history-item"><div class="line"><b>' +
          money(p.amount) +
          "</b>" +
          date(p.paidOn) +
          "</div><p>" +
          esc([p.method, p.reference].filter(Boolean).join(" · ")) +
          "</p>" +
          receiptLink(p) +
          "</div>",
      )
      .join("") || "<p>No payments recorded.</p>")
  );
}
function examHistory(x) {
  return (
    "<p>" +
    esc(x.semester || "Semester unassigned") +
    (x.backlog ? " · Backlog" : "") +
    "</p>" +
    (state.attempts || [])
      .filter((t) => t.exam === x.id)
      .map(
        (t) =>
          "<p>Previous attempt · " +
          date(t.date) +
          " · " +
          t.marks +
          "/" +
          t.maximum +
          " · " +
          esc(t.result) +
          "</p>",
      )
      .join("") +
    (admin && !state.sample && x.result === "Failed"
      ? btn("retake", "Schedule retake", "calendar-plus", x.id, "quick")
      : "")
  );
}
function metrics(students, tx, exams) {
  const trends = new Map();
  function group(d) {
    const m = d?.slice(0, 7) || "Undated";
    if (!trends.has(m)) trends.set(m, { m, count: 0, total: 0 });
    return trends.get(m);
  }
  for (const x of students) group(x.admitted).count++;
  for (const x of tx) group(x.paidOn).total += x.amount;
  const data = [...trends.values()].sort((a, b) => b.m.localeCompare(a.m));
  const max = Math.max(1, ...data.map((x) => x.total));
  const peak = Math.max(1, ...data.map((x) => x.count));
  const lines = data
    .map(
      (x) =>
        '<div class="month-row"><b>' +
        x.m +
        "</b><div>" +
        x.count +
        ' joined<progress max="' +
        peak +
        '" value="' +
        x.count +
        '"></progress></div><div>' +
        money(x.total) +
        '<progress max="' +
        max +
        '" value="' +
        Math.max(x.total, 0) +
        '"></progress></div></div>',
    )
    .join("");
  const colleges = state.colleges.filter(
    (c) =>
      (!collegeFilter || c.id === +collegeFilter) &&
      (!universityFilter || c.university === universityFilter),
  );
  return (
    '<article class="analysis"><h3>Admissions & collections</h3><p>By month · Undated includes opening balances</p><div class="scroll-data">' +
    (lines || empty) +
    "</div></article>" +
    '<article class="analysis"><h3>College performance</h3><p>Pass rate among graded exams</p><div class="scroll-data">' +
    (colleges
      .map((c) => {
        const graded = exams.filter(
          (x) => person(x.student)?.collegeId === c.id,
        );
        const n = graded.filter((x) => x.result === "Passed").length;
        return (
          '<button class="breakdown" data-act="performance" data-id="' +
          c.id +
          '"><span>' +
          esc(c.college) +
          "<br>" +
          esc(c.university) +
          "</span><b>" +
          (graded.length
            ? Math.round((n * 100) / graded.length) +
              "% · " +
              n +
              "/" +
              graded.length
            : "No grades") +
          "</b></button>"
        );
      })
      .join("") || empty) +
    "</div></article>"
  );
}
function showReports() {
  const params =
    (collegeFilter || "0") +
    "?university=" +
    encodeURIComponent(universityFilter) +
    "&from=" +
    rangeFrom +
    "&to=" +
    rangeTo;
  popup(
    "Download reports",
    "<p>Includes monthly trends, college performance, students, transactions and exams. University and college filters apply.</p><p>" +
      esc(universityFilter || "All universities") +
      " · " +
      esc(
        catalogue.colleges.find((c) => c.id === +collegeFilter)?.college ||
          "All colleges",
      ) +
      "</p><p>" +
      periodLabel() +
      '</p><a class="file-link" download href="/files/xlsx/' +
      params +
      '">' +
      icon("file-spreadsheet") +
      'Download Excel workbook</a><a class="file-link" download href="/files/pdf/' +
      params +
      '">' +
      icon("file-down") +
      "Download PDF report</a>",
  );
}
function reviews() {
  const files = state.documents
    .filter((d) => person(d.student))
    .sort(
      (a, b) => Number(b.review === "Pending") - Number(a.review === "Pending"),
    );
  popup(
    "Document reviews",
    "<p>Open a student to inspect files and record a decision.</p>" +
      (files
        .map(
          (d) =>
            '<button class="breakdown" data-act="detail" data-kind="Students" data-id="' +
            d.student +
            '"><span>' +
            esc(person(d.student).name) +
            "<br>" +
            esc(d.label) +
            "</span>" +
            pill(d.review, d.review === "Approved") +
            "</button>",
        )
        .join("") || empty),
  );
}
let pendingImport;
function bulk() {
  pendingImport = null;
  popup(
    "Import students",
    '<a class="file-link" download href="/files/template/0">Download Excel template</a><p>Use the first sheet or a UTF-8 CSV with the same headers. Enter an active college and university. Preserve leading zeros as text. Dates use YYYY-MM-DD.</p>' +
      filePicker(
        "bulkFile",
        ".xlsx,.csv",
        "CSV or XLSX · Up to 500 rows · 2 MB maximum",
      ),
    "previewImport",
    "Check rows",
  );
}
async function importResponse(action, data, res) {
  if (res.errors?.length) {
    pendingImport = null;
    popup(
      "Import needs changes",
      "<p>No accounts created. Correct the file and try again.</p>" +
        btn("bulk", "Choose another file", "file-up", "", "quick") +
        res.errors.map((x) => "<p>" + esc(x) + "</p>").join(""),
    );
    return;
  }
  if (action === "previewImport") {
    pendingImport = data;
    popup(
      "Confirm import",
      "<p>" +
        res.count +
        " rows passed validation. First entries</p><p>" +
        esc(res.preview.join(", ")) +
        "</p><p>Accounts will be created without passwords. Send each student a private setup link using the send icon in Students.</p>",
      "register",
      "Create " + res.count + " accounts",
    );
    return;
  }
  pendingImport = null;
  page = "Students";
  scope = filter = collegeFilter = universityFilter = "";
  await refresh();
  toast(
    res.ids.length +
      " students registered. Use Send access link to invite them.",
  );
}
async function managementAction(act, id) {
  if (act === "ledger" && !state.sample) return ledger();
  if (!admin || (state.sample && act !== "performance")) return;
  const x = state.records.find((x) => x.id === +id);
  switch (act) {
    case "manage":
      directory();
      break;
    case "academics":
      academics();
      break;
    case "archive":
    case "restore":
    case "rename":
    case "newAcademic":
      changeItem(act, id);
      break;
    case "reports":
      showReports();
      break;
    case "reviews":
      reviews();
      break;
    case "bulk":
      bulk();
      break;
    case "logs": {
      const { logs } = await api("logs", { id });
      popup(
        "Activity log",
        (logs
          .map(
            (l) =>
              '<div class="history-item"><b>' +
              esc(l.action) +
              "</b><p>" +
              esc(l.detail) +
              "</p><p>Admin #" +
              l.actor +
              " · " +
              new Date(l.stamp).toLocaleString("en-IN") +
              "</p></div>",
          )
          .join("") || empty) +
          (logs.length === 100
            ? btn(
                "logs",
                "Older entries",
                "arrow-down",
                logs.at(-1).id,
                "quick",
              )
            : ""),
      );
      break;
    }
    case "performance": {
      dateDrill = !!(rangeFrom || rangeTo);
      collegeFilter = id;
      universityFilter = catalogue.colleges.find(
        (c) => c.id === +id,
      ).university;
      useData(catalogue);
      page = "Results";
      filter = scope = "";
      render();
      scrollTo(0, 0);
      break;
    }
    case "backlogs":
      page = "Exams";
      filter = "";
      scope = "Backlog";
      render();
      scrollTo(0, 0);
      break;
    case "plan": {
      popup(
        "Monthly instalments",
        '<label>Student<select name="student" required>' +
          choices(
            [
              ["", "Select student"],
              ...state.students.map((s) => [s.id, s.name + " #" + s.id]),
            ],
            "",
          ) +
          "</select></label>" +
          input("title", "Fee title") +
          input("amount", "Total for the entire plan (₹)", "number") +
          input("count", "Number of months (2–24)", "number", 3) +
          input("date", "First due date", "date", today()) +
          "<p>Creates separate monthly dues. Any extra paise go to the earliest instalments.</p>",
        "plan",
        "Create plan",
      );
      break;
    }
    case "pay": {
      const request = Array.from(
        crypto.getRandomValues(new Uint32Array(4)),
      ).join("-");
      popup(
        "Record payment",
        "<p>" +
          esc(person(x.student).name) +
          " · " +
          esc(x.title) +
          " · " +
          money(x.total - x.paid) +
          " due</p>" +
          hidden("id", id) +
          hidden("request", request) +
          input("amount", "Amount (₹)", "number", (x.total - x.paid) / 100) +
          input("paidOn", "Payment date", "date", today()) +
          dropdown("method", "Method", [
            "Cash",
            "UPI",
            "Bank transfer",
            "Card",
            "Other",
          ]) +
          input("reference", "Reference", "text", "", true),
        "payment",
        "Record and issue receipt",
      );
      break;
    }
    case "retake":
      popup(
        "Schedule retake",
        hidden("id", id) +
          input("date", "Exam date", "date") +
          input("time", "Start time", "time") +
          input("details", "Venue", "text", "", true),
        "retake",
        "Schedule",
      );
      break;
    case "review": {
      const d = state.documents.find((d) => d.id === +id);
      popup(
        "Review document",
        hidden("id", id) +
          hidden("version", d.updated) +
          "<p>" +
          esc(person(d.student).name) +
          " · " +
          esc(d.label) +
          "</p>" +
          dropdown(
            "decision",
            "Decision",
            ["Approved", "Rejected", "Resubmit"],
            d.review,
          ) +
          (d.kind === "aadhaar"
            ? '<label class="confirm-mask"><input type="checkbox" name="checkedMask" value="yes">I verified that the first eight digits are hidden. Required for approval.</label><p>Never enter ID numbers in feedback. Remove unmasked copies from the student profile.</p>'
            : "") +
          input("feedback", "Reason or instructions", "text", "", true),
        "review",
        "Save decision",
      );
      break;
    }
    case "life": {
      const s = person(+id);
      popup(
        "Student status",
        hidden("id", id) +
          "<p>" +
          esc(s.name) +
          "</p>" +
          dropdown(
            "life",
            "Status",
            ["Active", "Completed", "Suspended", "Discontinued"],
            s.life,
          ) +
          input("reason", "Reason", "text", "", true) +
          "<p>Suspended and discontinued students lose access immediately. Completed students retain access until automatic expiry.</p>",
        "lifecycle",
        "Update status",
      );
      break;
    }
  }
}
