// Pages for Staff and PRO accounts. The server sends only the students each account may see.
const isTeam = () => ["staff", "pro"].includes(state.me.role);
const isPro = () => state.me.role === "pro";
function teamMenu() {
  return [
    "Dashboard",
    ...(isPro() ? [] : ["PRO"]),
    ...(state.permissions.viewStudents ? ["Students", "Fees", "Results"] : []),
  ];
}
const feeDue = (x) => x.total - x.paid;
const joinedThisMonth = (s) => s.admitted?.slice(0, 7) === today().slice(0, 7);
const studentFilters = {
  Joined: ["Joined this month", joinedThisMonth],
  Dues: ["Fees due", (s) => s.balance > 0],
  Setup: ["Account not set up", (s) => !s.ready],
  Deletable: ["Ready to delete", (s) => s.deletable],
};
const resultFilters = {
  Missing: ["No results", (s) => !s.resultCount],
  Failed: ["Failed or absent", (s) => s.failedCount],
  Passed: ["All passed", (s) => s.resultCount && !s.failedCount],
};
const feeFilters = {
  Overdue: ["Overdue", (x) => feeDue(x) > 0 && x.date < today()],
  Outstanding: ["Due", (x) => feeDue(x) > 0],
  Paid: ["Paid", (x) => feeDue(x) <= 0],
};
const proName = (s) => state.team.find((m) => m.id === s.managerId)?.name;

function teamActions() {
  const { createStudent, createPro } = state.permissions;
  return (
    (canEditResults() ? btn("collect", "Record payment", "wallet") : "") +
    (createStudent ? btn("admit", "Add student", "user-plus") : "") +
    (createPro ? btn("member", "Add PRO", "user-check", state.me.id) : "") +
    (canEditResults() ? btn("resultImport", "Import results", "file-up") : "")
  );
}
function filterChips(filters) {
  const chip = (key, label) =>
    '<button type="button" data-act="nav" data-id="' + page + '" data-scope="' + key + '" aria-pressed="' + (scope === key) + '">' + esc(label) + "</button>";
  const member = scope.startsWith("pro:") && state.team.find((m) => m.id === +scope.slice(4));
  return '<div class="filter-chips" role="group" aria-label="Filter">' + chip("", "All") +
    (member ? chip(scope, "PRO: " + member.name) : "") +
    Object.entries(filters).map(([key, [label]]) => chip(key, label)).join("") + "</div>";
}
function scoped(list, filters) {
  if (scope.startsWith("pro:")) return list.filter((x) => x.managerId === +scope.slice(4));
  return filters[scope] ? list.filter(filters[scope][1]) : list;
}
function peoplePage(label, items, renderItem, { action = "", chips = "" } = {}) {
  return `<section class="directory people-page"><div class="directory-heading">
    <input type="search" aria-label="Search ${label}" placeholder="Search ${label === "PROs" ? label : label.toLowerCase()}">${action}</div>${chips}
    <article><ul aria-label="${label}">${items.map(renderItem).join("")}</ul>
    <p ${items.length ? "hidden" : ""}>${items.length ? "No matches" : "Nothing to show here yet."}</p></article></section>`;
}
function personItem(x, lines, badge, actions) {
  return `<li><div class="person-head">${avatar(x)}<div><strong>${esc(x.name)}</strong>${lines.filter(Boolean).map((l) => "<p>" + esc(l) + "</p>").join("")}</div>${badge}</div>
    <div class="row-actions">${actions}</div></li>`;
}
const balancePill = (s) => pill(s.balance > 0 ? money(s.balance) + " due" : "No dues", s.balance <= 0);
function resultPill(s) {
  if (!s.resultCount) return pill("No results", false);
  return s.failedCount ? pill(s.failedCount + " not passed", false) : pill(s.resultCount + " passed", true);
}
const inviteButton = (x, allowed) =>
  allowed && !x.ready ? btn("invite", "Send access link", "send", x.id) : "";
const deleteButton = (s) =>
  isPro() && state.permissions.createStudent && s.deletable ? btn("delete", "Delete student", "trash-2", s.id, "danger") : "";

function teamDashboard() {
  const { me, team, students, records, permissions } = state;
  const sum = (list, value) => list.reduce((n, x) => n + value(x), 0);
  const overdue = records.filter(feeFilters.Overdue[1]);
  const billed = sum(records, (x) => x.total), paid = sum(records, (x) => x.paid);
  const percent = billed ? Math.round((paid * 100) / billed) : 0;
  const stats = [];
  if (!isPro()) stats.push(["PRO", "", "user-check", team.length, "PROs", "In your team"]);
  if (permissions.viewStudents) {
    stats.push(
      ["Students", "", "users", students.length, "Students", students.filter(joinedThisMonth).length + " joined this month"],
      ["Fees", "Outstanding", "clock", money(billed - paid), "Fees due", overdue.length ? money(sum(overdue, feeDue)) + " overdue" : "Nothing overdue"],
      ["Results", "Missing", "clipboard-list", students.filter(resultFilters.Missing[1]).length, "Results pending", "Students without results"],
    );
    if (isPro()) stats.push(["Students", "Deletable", "user-round-check", students.filter((s) => s.deletable).length, "Ready to delete", "Passed, no fees due"]);
  }
  const drill = (target, key, label, value) =>
    `<button class="breakdown" data-act="nav" data-id="${target}" data-scope="${key}"><span>${esc(label)}</span><b>${esc(value)}</b>${icon("chevron-right")}</button>`;
  const count = (filter) => students.filter(filter).length;
  const panels = !permissions.viewStudents ? "" : `<div class="grid">
    <article class="analysis"><h3>Fee collection</h3><p>${money(billed)} billed across ${countOf(records.length, "fee")}</p><div class="chart">
      <div class="ring" style="--amount:${percent}%"><strong>${billed ? percent + "%" : "—"}</strong><span>collected</span></div>
      <div>${drill("Fees", "Paid", "Paid", money(paid))}${drill("Fees", "Outstanding", "Due", money(billed - paid))}${drill("Fees", "Overdue", "Of which overdue", money(sum(overdue, feeDue)))}</div></div></article>
    <article class="analysis"><h3>Follow up</h3><p>Students who need your attention</p>
      ${drill("Students", "Dues", "Fees due", count(studentFilters.Dues[1]))}
      ${drill("Results", "Missing", "Results not entered", count(resultFilters.Missing[1]))}
      ${drill("Results", "Failed", "Failed or absent", count(resultFilters.Failed[1]))}
      ${drill("Students", "Setup", "Accounts not set up", count(studentFilters.Setup[1]))}</article>
    ${isPro() ? "" : `<article class="analysis"><h3>Students by PRO</h3>${team.map((m) => {
      const n = students.filter((s) => s.managerId === m.id).length;
      return `<button class="course-bar" data-act="nav" data-id="Students" data-scope="pro:${m.id}"><span class="line">${esc(m.name)}<b>${n}</b></span><progress max="${students.length || 1}" value="${n}"></progress></button>`;
    }).join("") || "<p>No PROs in your team yet.</p>"}</article>`}
    <article><div class="line"><h3>Recent students</h3>${btn("nav", "View all", "arrow-up-right", "Students", "link")}</div>
      ${students.slice(0, 4).map((s) => `<div class="record"><button class="detail" data-act="studentCard" data-id="${s.id}">${avatar(s)}<div><b>${esc(s.name)}</b><p>${esc([s.course, s.college].filter(Boolean).join(" · "))}</p></div>${balancePill(s)}${icon("chevron-right")}</button></div>`).join("") || "<p>No students yet.</p>"}</article></div>`;
  const actions = teamActions();
  return `<div class="hero"><div><h2>Welcome, ${esc(me.name)}</h2><p>${isPro() ? "PRO" : "Staff"} · ${date(today())}</p>${actions ? '<div class="hero-actions">' + actions + "</div>" : ""}</div><img src="/campus.svg" alt=""></div>
    ${stats.length ? '<div class="stats team-stats">' + stats.map(([target, key, symbol, value, label, note]) =>
      `<button class="metric" data-act="nav" data-id="${target}" data-scope="${key}">${icon(symbol)}<strong>${value}</strong>${label}<span class="note">${note}</span>${icon("arrow-up-right")}</button>`).join("") + "</div>" : ""}
    ${panels || "<p>Student list access is disabled for your role.</p>"}`;
}
function teamPage() {
  const { team, students, records, permissions } = state;
  if (page === "PRO")
    return peoplePage("PROs", team, (m) => {
      const own = students.filter((s) => s.managerId === m.id);
      return personItem(m, [m.phone, permissions.viewStudents && countOf(own.length, "student") + " · " + money(own.reduce((n, s) => n + s.balance, 0)) + " due"],
        pill(m.ready ? "Active" : "Not set up", m.ready),
        (permissions.viewStudents ? btn("viewPro", "View students", "graduation-cap", m.id) : "") + inviteButton(m, permissions.createPro));
    }, { action: permissions.createPro ? btn("member", "Add PRO", "user-check", state.me.id, "primary") : "" });
  if (page === "Students")
    return peoplePage("Students", scoped(students, studentFilters), (s) =>
      personItem(s, [
        [s.admissionNumber, s.course].filter(Boolean).join(" · "), s.college,
        isPro() ? s.phone : "PRO: " + (proName(s) || "—"),
        s.deletable && "All examinations passed, no fees due.",
      ], balancePill(s),
      btn("studentCard", "Details", "user-round", s.id) + collectButton(s) + btn("results", "Results", "clipboard-list", s.id) + deleteButton(s)),
    { action: permissions.createStudent ? btn("admit", "Add student", "user-plus", "", "primary") : "", chips: filterChips(studentFilters) });
  if (page === "Results")
    return peoplePage("Results", scoped(students, resultFilters), (s) =>
      personItem(s, [[s.admissionNumber, s.course].filter(Boolean).join(" · "), s.college], resultPill(s),
        btn("results", "View results", "clipboard-list", s.id) + (canEditResults() ? btn("addResult", "Add result", "plus", s.id) : "")),
    { action: canEditResults() ? btn("resultImport", "Import results", "file-up", "", "primary") : "", chips: filterChips(resultFilters) });
  if (page === "Fees")
    return peoplePage("Fees", scoped(records, feeFilters), (x) => {
      const s = person(x.student);
      const late = feeFilters.Overdue[1](x);
      return personItem(s, [x.title + " · " + (late ? "Overdue since " : "Due ") + date(x.date), money(x.paid) + " paid of " + money(x.total), s.phone],
        pill(feeDue(x) > 0 ? money(feeDue(x)) + " due" : "Paid", feeDue(x) <= 0), btn("studentCard", "Student details", "user-round", s.id) + (feeDue(x) > 0 ? collectButton(s) : ""));
    }, {
      action: (canEditResults() ? btn("collect", "Record payment", "wallet", "", "primary") : "") + btn("ledger", "Payments & receipts", "history"),
      chips: filterChips(feeFilters),
    });
  return teamDashboard();
}
function studentCard(id) {
  const s = person(+id);
  if (!s) return;
  popup("Student details", avatar(s, true) + "<h3>" + esc(s.name) + "</h3>" +
    Object.entries({
      "Mobile number": s.phone,
      "Admission No.": s.admissionNumber,
      Course: s.course,
      College: s.college,
      Batch: s.batch,
      "Group of study": s.studyGroup,
      "Admission date": date(s.admitted),
      PRO: isPro() ? state.me.name : proName(s),
      Status: s.life || "Active",
      "Portal account": s.ready ? "Set up" : "Not set up",
      "Fees due": money(s.balance),
      Results: s.resultCount ? s.resultCount + " entered" + (s.failedCount ? ", " + s.failedCount + " not passed" : "") : "None entered",
    }).map(([k, v]) => '<div class="line field"><span>' + k + "</span><b>" + esc(v || "—") + "</b></div>").join("") +
    '<div class="row-actions">' + collectButton(s) + btn("results", "Results", "clipboard-list", s.id) + inviteButton(s, state.permissions.createStudent) + deleteButton(s) + "</div>");
}
