// Generate a self-contained snapshot for the admin preview. No accounts are persisted.
function sampleSchool(me) {
  const colleges = [
    "Valley College",
    "Hillside College",
    "Riverbank College",
    "Sunrise College",
  ].map((college, i) => ({
    college,
    id: i + 1,
    university: i < 2 ? "Valley Open University" : "Coastal University",
  }));
  const students = [],
    records = [];
  const day = (offset) =>
    new Date(Date.parse(today()) + offset * 86400000)
      .toISOString()
      .slice(0, 10);
  const names = [
    "Asha",
    "Ravi",
    "Keerthi",
    "Sahil",
    "Priya",
    "Arjun",
    "Sneha",
    "Farah",
    "Kiran",
    "Neha",
    "Rohan",
    "Meera",
  ];
  const courses = ["B.Com", "B.A.", "B.Sc."];
  const add = (student, kind, title, offset, values) =>
    records.push({
      id: -(records.length + 1),
      student,
      kind,
      title,
      date: day(offset),
      ...values,
    });
  for (let i = 0; i < 36; i++) {
    const id = -(i + 1),
      completed = i < 10,
      certificate = i < 8 ? day(-5) : "";
    const total = [600000, 850000, 950000][i % 3];
    const paid = Math.round(
      total * (i < 6 ? 1 : i < 8 ? 0.75 : [1, 0.5, 1, 0.8, 0][i % 5]),
    );
    students.push({
      id,
      name: names[i % 12] + " " + ["Kumar", "Rao", "Reddy"][Math.floor(i / 12)],
      phone: "Demo " + (101 + i),
      course: courses[i % 3],
      admissionNumber: "DEMO-" + String(i + 1).padStart(4, "0"),
      batch: completed ? "2023–2026" : "2025–2028",
      studyGroup: [
        "Computer Applications",
        "History, Economics, Political Science",
        "Mathematics, Physics, Chemistry",
      ][i % 3],
      collegeId: colleges[i % 4].id,
      college: colleges[i % 4].college,
      university: colleges[i % 4].university,
      admitted: day(-200 + ((i * 19) % 155)),
      dob: day(-6500 - i * 37),
      certificate,
      balance: total - paid,
      examsPassed: Number(completed),
      deletable: Number(completed && paid === total),
    });
    add(id, "Fees", "Tuition", i % 3 === 0 ? 12 : -10 - i, {
      total,
      paid,
      details: "Annual tuition fee",
    });
  }
  records.sort((a, b) => a.date.localeCompare(b.date));
  const payments = records
    .filter((x) => x.kind === "Fees" && x.paid > 0)
    .map((x, i) => ({
      student: x.student,
      fee: x.id,
      amount: x.paid,
      paidOn: day(-1 - ((i * 13) % 42)),
      method: "Sample",
    }));
  return { me, students, records, colleges, payments, sample: true };
}
let rangeFrom = "",
  rangeTo = "",
  dateDrill = false;
function inPeriod(day) {
  return (
    (!rangeFrom && !rangeTo) ||
    (!!day && (!rangeFrom || day >= rangeFrom) && (!rangeTo || day <= rangeTo))
  );
}
function periodLabel() {
  if (rangeFrom && rangeTo) return date(rangeFrom) + " – " + date(rangeTo);
  if (rangeFrom) return "From " + date(rangeFrom);
  if (rangeTo) return "Through " + date(rangeTo);
  return "All dates";
}
function periodPresets() {
  const now = today(), year = +now.slice(0, 4), month = +now.slice(5, 7);
  const quarter = new Date(Date.UTC(year, month - 3, 1)).toISOString().slice(0, 10);
  return [
    ["month", "This month", now.slice(0, 8) + "01"],
    ["quarter", "3 months", quarter],
    ["year", "This year", year + "-01-01"],
  ];
}
// In January this month and this year start on the same day, so remember which was chosen.
let chosenPreset = "";
function presetPeriod(id) {
  chosenPreset = id;
  rangeFrom = periodPresets().find((x) => x[0] === id)[2];
  rangeTo = today();
  content();
}
function periodControls() {
  const current = !rangeFrom && !rangeTo
    ? "all"
    : rangeTo !== today() ? "custom"
      : (periodPresets().filter((x) => x[2] === rangeFrom).sort((a, b) => (b[0] === chosenPreset) - (a[0] === chosenPreset))[0]?.[0] || "custom");
  const chip = (act, label, id, key) =>
    '<button type="button" data-act="' + act + '" data-id="' + id + '" aria-pressed="' + (current === key) + '">' + label + "</button>";
  return (
    '<section class="period" aria-label="Dashboard dates"><div class="presets">' +
    chip("resetPeriod", "All dates", "", "all") +
    periodPresets().map(([key, label]) => chip("periodPreset", label, key, key)).join("") +
    "</div><details " + (current === "custom" ? "open" : "") + "><summary>" + icon("calendar-range") +
    'Custom dates</summary><div class="custom-dates">' +
    input("fromDate", "From date", "date", rangeFrom, true) +
    input("toDate", "To date", "date", rangeTo, true) +
    btn("applyPeriod", "Apply", "check", "", "primary") +
    "</div></details></section>"
  );
}
function applyPeriod(clear) {
  const from = $('.period [name="fromDate"]'),
    to = $('.period [name="toDate"]');
  if (!clear) {
    if (!from.reportValidity() || !to.reportValidity()) return;
    if (from.value && to.value && from.value > to.value) {
      to.focus();
      return toast("To date must be on or after From date.");
    }
  }
  rangeFrom = clear ? "" : from.value;
  rangeTo = clear ? "" : to.value;
  content();
}
function dashboardPayments() {
  return (state.payments || []).filter(
    (x) =>
      inPeriod(x.paidOn) &&
      ((!universityFilter && !collegeFilter) || person(x.student)),
  );
}
function analytics(students, fees) {
  const sum = (fn) => fees.reduce((n, x) => n + fn(x), 0);
  const billed = sum((x) => x.total),
    paid = sum((x) => x.paid);
  const overdue = sum((x) => (x.date < today() ? x.total - x.paid : 0));
  const percent = (n, total) => (total ? Math.round((n / total) * 100) : 0);
  const ring = (n, total, caption) =>
    `<div class="ring" style="--amount:${percent(n, total)}%"><strong>${total ? percent(n, total) + "%" : "—"}</strong><span>${caption}</span></div>`;
  const drill = (page, scope, label, value) =>
    `<button class="breakdown" data-act="nav" data-id="${page}" data-scope="${esc(scope)}"><span>${esc(label)}</span><b>${esc(value)}</b>${icon("chevron-right")}</button>`;
  const courses = new Map();
  for (const x of students)
    courses.set(x.course, (courses.get(x.course) || 0) + 1);
  const issued = state.students.filter(
    (x) => x.certificate && inPeriod(x.certificate),
  ).length;
  return `<article class="analysis"><h3>Fee collection</h3><p>${money(billed)} billed across ${fees.length} fee records${rangeFrom || rangeTo ? " · Current balances by due date" : ""}</p>
 <div class="chart">${ring(paid, billed, "collected")}<div>
 ${drill("Fees", "Collected", "Paid", money(paid))}
 ${drill("Fees", "Outstanding", "Balance", money(billed - paid))}
 ${drill("Fees", "Overdue", "Of which overdue", money(overdue))}
 </div></div></article>
 <article class="analysis"><h3>Enrolment by course</h3>${
   [...courses]
     .sort((a, b) => b[1] - a[1])
     .map(
       ([name, n]) =>
         `<button class="course-bar" data-act="nav" data-id="Students" data-scope="Course · ${esc(name)}"><span class="line">${esc(name)}<b>${n}</b></span><progress max="${students.length}" value="${n}"></progress></button>`,
     )
     .join("") || "<p>No enrolments yet.</p>"
 }</article>
 <article class="analysis"><h3>Student progress</h3>
 ${drill("Students", "Active", "Active accounts", students.filter((x) => lifeOf(x) === "Active").length)}
 ${drill("Students", "Dues", "Students with dues", students.filter((x) => x.balance > 0).length)}
 ${drill("Students", "Certified", "Certificates received", issued)}
 </article>`;
}
function matchesScope(x) {
  if (!scope) return true;
  if (scope.startsWith("Course · "))
    return x.course === scope.slice("Course · ".length);
  if (scope.startsWith("pro:")) return x.managerId === +scope.slice(4);
  switch (scope) {
    case "Paid":
      return x.total <= x.paid;
    case "Active":
      return lifeOf(x) === "Active";
    case "Deletable":
      return x.deletable;
    case "Dues":
      return x.balance > 0;
    case "Certified":
      return !!x.certificate;
    case "Overdue":
      return x.total > x.paid && x.date < today();
    case "Outstanding":
      return x.total > x.paid;
    case "Collected":
      return x.paid > 0;
    default: return false;
  }
}
