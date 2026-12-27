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
      expired: Number(!!certificate && paid === total),
    });
    add(id, "Fees", "Tuition", i % 3 === 0 ? 12 : -10 - i, {
      total,
      paid,
      details: "Annual tuition fee",
    });
    const subjects = ["English", "Mathematics", "Science", "Social studies"];
    if (i % 3 === 1)
      subjects.splice(1, 3, "History", "Economics", "Political science");
    if (i % 3 === 2) subjects.splice(2, 2, "Physics", "Chemistry");
    subjects.forEach((title, j) => {
      const pending = !completed && j === 3 && i % 5 !== 0;
      const marks = pending
        ? 0
        : completed
          ? 60 + ((i * 7 + j * 13) % 38)
          : 25 + ((i * 17 + j * 11) % 74);
      add(id, "Exams", title, pending ? 4 + (i % 4) : -70 + j * 8, {
        time: i % 2 ? "10:00" : "14:00",
        details: "Hall " + ((i % 3) + 1),
        marks,
        maximum: 100,
        result: pending ? "Pending" : marks >= 35 ? "Passed" : "Failed",
      });
    });
  }
  [
    "Assignment submission",
    "Practical orientation",
    "Hall ticket release",
    "Counselling day",
  ].forEach((title, i) =>
    add(null, "Dates", title, 2 + i * 7, {
      details: "Admissions office · 10 am",
    }),
  );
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
function periodControls() {
  return (
    '<section class="period" aria-label="Dashboard dates">' +
    input("fromDate", "From date", "date", rangeFrom, true) +
    input("toDate", "To date", "date", rangeTo, true) +
    btn("applyPeriod", "Apply", "check", "", "primary") +
    btn("resetPeriod", "All dates", "rotate-ccw", "", "link") +
    "</section>"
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
function analytics(students, fees, exams) {
  const sum = (fn) => fees.reduce((n, x) => n + fn(x), 0);
  const billed = sum((x) => x.total),
    paid = sum((x) => x.paid);
  const overdue = sum((x) => (x.date < today() ? x.total - x.paid : 0));
  const passed = exams.filter((x) => x.result === "Passed").length;
  const failed = exams.filter((x) => x.result === "Failed").length;
  const graded = passed + failed;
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
  function byInstitution(key, title) {
    const groups = new Map();
    for (const x of students) {
      const name = x.collegeId
        ? key === "university"
          ? x.university
          : x.college + " · " + x.university
        : "Unassigned";
      groups.set(name, (groups.get(name) || 0) + 1);
    }
    return (
      '<article class="analysis"><h3>' +
      title +
      "</h3>" +
      ([...groups]
        .sort((a, b) => b[1] - a[1])
        .map(([name, n]) => drill("Students", key + " · " + name, name, n))
        .join("") || "<p>No enrolments yet.</p>") +
      "</article>"
    );
  }
  return `<article class="analysis"><h3>Fee collection</h3><p>${money(billed)} billed across ${fees.length} fee records${rangeFrom || rangeTo ? " · Current balances by due date" : ""}</p>
 <div class="chart">${ring(paid, billed, "collected")}<div>
 ${drill("Fees", "Collected", "Paid", money(paid))}
 ${drill("Fees", "Outstanding", "Balance", money(billed - paid))}
 ${drill("Fees", "Overdue", "Of which overdue", money(overdue))}
 </div></div></article>
 <article class="analysis exams"><h3>Exam performance</h3><p>Pass rate across ${graded} graded exams</p>
 <div class="chart">${ring(passed, graded, "passed")}<div>
 ${drill("Exams", "Passed", "Passed", passed)}
 ${drill("Exams", "Failed", "Failed", failed)}
 ${drill("Exams", "Pending", "Pending", exams.length - graded)}
 </div></div></article>
 ${byInstitution("university", "Enrolment by university")}${byInstitution("college", "Enrolment by college")}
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
 ${drill("Students", "Awaiting certificate", "Passed all exams, awaiting certificate", students.filter((x) => awaitingCertificate(x, rows("Exams"))).length)}
 </article>`;
}
function awaitingCertificate(student, exams) {
  const own = exams.filter((x) => x.student === student.id);
  return (
    !student.certificate &&
    own.length > 0 &&
    own.every((x) => x.result === "Passed")
  );
}
function matchesScope(x) {
  if (!scope) return true;
  if (scope.startsWith("university · "))
    return scope === "university · " + (x.university || "Unassigned");
  if (scope.startsWith("college · "))
    return (
      scope ===
      "college · " +
        (x.collegeId ? x.college + " · " + x.university : "Unassigned")
    );
  if (scope.startsWith("Course · "))
    return x.course === scope.slice("Course · ".length);
  switch (scope) {
    case "Active":
      return lifeOf(x) === "Active";
    case "Backlog":
      return x.backlog;
    case "Expired":
      return x.expired;
    case "Dues":
      return x.balance > 0;
    case "Certified":
      return !!x.certificate;
    case "Awaiting certificate":
      return awaitingCertificate(x, rows("Exams"));
    case "Overdue":
      return x.total > x.paid && x.date < today();
    case "Outstanding":
      return x.total > x.paid;
    case "Collected":
      return x.paid > 0;
    case "Upcoming":
      return x.date >= today();
    default:
      return x.result === scope;
  }
}

function academicGraph(records) {
  const results = records.filter(
    (x) =>
      x.maximum > 0 &&
      x.marks != null &&
      ["Passed", "Failed"].includes(x.result),
  );
  const title = "<h3>Academic performance</h3>";
  if (!results.length)
    return (
      '<article class="academic-chart">' +
      title +
      "<p>Your graph will appear when marks are published.</p></article>"
    );
  const groups = new Map();
  for (const x of results) {
    const semester = x.semester || "Unassigned semester";
    if (!groups.has(semester)) groups.set(semester, []);
    groups.get(semester).push(x);
  }
  function score(rows) {
    const earned = rows.reduce((n, x) => n + Number(x.marks), 0),
      maximum = rows.reduce((n, x) => n + Number(x.maximum), 0);
    const pct = Math.round((earned / maximum) * 1000) / 10;
    return { pct, earned, maximum };
  }
  function bar(label, rows, failed = false) {
    const { pct, earned, maximum } = score(rows);
    return (
      '<span class="grade-label"><span>' +
      esc(label) +
      "</span><b>" +
      pct +
      '%</b></span><span class="grade-track"><span class="' +
      (failed ? "grade-low" : "grade-fill") +
      '" style="width:' +
      Math.min(100, Math.max(0, pct)) +
      '%"></span></span><span class="grade-caption">' +
      earned +
      " / " +
      maximum +
      " marks</span>"
    );
  }
  return (
    '<article class="academic-chart">' +
    title +
    "<p>Overall " +
    score(results).pct +
    "% &middot; " +
    results.filter((x) => x.result === "Passed").length +
    " of " +
    results.length +
    " passed</p><p>Expand a semester for subject scores.</p>" +
    [...groups]
      .map(
        ([term, items], i) =>
          "<details " +
          (i === groups.size - 1 ? "open" : "") +
          "><summary>" +
          bar(term, items) +
          "</summary>" +
          items
            .map(
              (x) =>
                '<button type="button" data-act="detail" data-kind="Results" data-id="' +
                x.id +
                '">' +
                bar(x.title + " · " + x.result, [x], x.result === "Failed") +
                "</button>",
            )
            .join("") +
          "</details>",
      )
      .join("") +
    "</article>"
  );
}
