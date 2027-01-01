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
const feePill = (x) => pill(feeDue(x) > 0 ? money(feeDue(x)) + " due" : "Paid", feeDue(x) <= 0);
const feeText = (x) => ({
  line: x.title,
  brief: [x.title, feeDue(x) > 0 && (feeFilters.Overdue[1](x) ? "Overdue since " : "Due ") + date(x.date)].filter(Boolean).join(" · "),
  info: [(feeFilters.Overdue[1](x) ? "Overdue since " : "Due ") + date(x.date), money(x.paid) + " paid of " + money(x.total), x.details],
});
// Filters on the admin's and students' own lists. matchesScope applies them.
const listFilters = {
  Students: { Active: ["Active"], Dues: ["Fees due"], Deletable: ["Ready to delete"] },
  Fees: feeFilters,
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
// One toolbar and one row design for every list page, whatever the role.
// main is the page's primary button. On phones it floats, and the other actions move into a slide-up menu.
const moreButton = (label) => btn("more", label, "ellipsis-vertical", "", "more");
// The clear button appears once something is typed.
const searchBox = (label, hint, value = "") => '<div class="search">' + icon("search") +
  `<input type="search" enterkeyhint="search" autocomplete="off" aria-label="${label}" placeholder="${hint}" value="${esc(value)}">` +
  btn("clearSearch", "Clear search", "x") + "</div>";
const listBar = (search, links = "", main = "") => '<div class="list-bar">' + search +
  (links ? '<div class="list-actions">' + links + "</div>" + moreButton("More actions") : "") + main + "</div>";
function showMore(button) {
  const row = button.closest("li");
  popup(
    row ? esc(row.querySelector(".person-head b").textContent) : "More actions",
    (row ? '<div class="sheet-info">' + row.querySelector(".person-line").outerHTML + row.querySelector(".person-info").innerHTML + "</div>" : "") +
      '<div class="sheet-actions">' + (row || button.parentElement).querySelector(row ? ".row-actions" : ".list-actions").innerHTML + "</div>",
  );
}
function peoplePage(label, items, renderItem, { action = "", links = "", chips = "" } = {}) {
  return `<section class="directory people-page">${listBar(
    searchBox("Search " + label, "Search " + (label === "PROs" ? label : label.toLowerCase())), links, action)}${chips}
    <ul class="people-list" aria-label="${label}">${items.map(renderItem).join("")}</ul>
    <p class="list-empty" ${items.length ? "hidden" : ""}>${items.length ? "No matches" : "Nothing to show here yet."}</p></section>`;
}
// open: [action, id, kind] makes the name a button. mark replaces the avatar. brief is the phone's short text.
// quiet marks a normal status that phones leave out.
function personItem(x, { name = x.name, mark = avatar(x), line, info = [], brief = [line, info[0]].filter(Boolean).join(" · "), badge = "", quiet, files = "", actions = "", open }) {
  const text = (lines) => lines.filter(Boolean).map((l) => "<p>" + esc(l) + "</p>").join("");
  const head = mark + "<div><b>" + esc(name) + (open ? icon("chevron-right") : "") + "</b>" + '<p class="person-line">' + esc(line) + '</p><p class="person-brief">' + esc(brief).replace(/(Due )?\d+ \w{3,4} \d{4}/g, (due) => due.replaceAll(" ", "&nbsp;")) + "</p></div>";
  return "<li>" +
    (open ? `<button type="button" class="person-head detail" data-act="${open[0]}" data-id="${open[1]}" data-kind="${open[2] || ""}">${head}</button>` : '<div class="person-head">' + head + "</div>") +
    '<div class="person-info">' + text(info) + files + '</div><div class="person-status' + (quiet ? " quiet" : "") + '">' + badge + '</div><div class="row-actions">' + actions + "</div>" +
    (actions ? moreButton("Actions for " + esc(name)) : "") + "</li>";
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
      `<button class="metric" data-act="nav" data-id="${target}" data-scope="${key}">${icon(symbol)}<strong>${value}</strong>${label}<span class="note${lateNote(note)}">${note}</span>${icon("arrow-up-right")}</button>`).join("") + "</div>" : ""}
    ${panels || "<p>Student list access is disabled for your role.</p>"}`;
}
function teamPage() {
  const { team, students, records, permissions } = state;
  if (page === "PRO")
    return peoplePage("PROs", team, (m) => {
      const own = students.filter((s) => s.managerId === m.id);
      return personItem(m, {
        line: m.phone,
        info: permissions.viewStudents ? [countOf(own.length, "student"), money(own.reduce((n, s) => n + s.balance, 0)) + " due"] : [],
        badge: pill(m.ready ? "Active" : "Not set up", m.ready),
        quiet: m.ready,
        brief: permissions.viewStudents ? countOf(own.length, "student") : m.phone,
        actions: (permissions.viewStudents ? btn("viewPro", "View students", "graduation-cap", m.id) : "") + inviteButton(m, permissions.createPro),
      });
    }, { action: permissions.createPro ? btn("member", "Add PRO", "user-plus", state.me.id, "primary") : "" });
  const course = (s) => [s.admissionNumber, s.course].filter(Boolean).join(" · ");
  if (page === "Students")
    return peoplePage("Students", scoped(students, studentFilters), (s) =>
      personItem(s, {
        line: course(s),
        info: [s.college, isPro() ? s.phone : "PRO: " + (proName(s) || "—"), s.deletable && "All examinations passed"],
        badge: balancePill(s),
        actions: collectButton(s) + btn("results", "Results", "clipboard-list", s.id) + deleteButton(s),
        open: ["studentCard", s.id],
      }),
    { action: permissions.createStudent ? btn("admit", "Add student", "user-plus", "", "primary") : "", chips: filterChips(studentFilters) });
  if (page === "Results")
    return peoplePage("Results", scoped(students, resultFilters), (s) =>
      personItem(s, {
        line: course(s),
        info: [s.college],
        badge: resultPill(s),
        actions: btn("results", "View results", "clipboard-list", s.id) + (canEditResults() ? btn("addResult", "Add result", "plus", s.id) : ""),
        open: ["results", s.id],
      }),
    { action: canEditResults() ? btn("resultImport", "Import results", "file-up", "", "primary") : "", chips: filterChips(resultFilters) });
  if (page === "Fees")
    return peoplePage("Fees", scoped(records, feeFilters), (x) => {
      const s = person(x.student);
      return personItem(s, {
        ...feeText(x),
        badge: feePill(x),
        actions: feeDue(x) > 0 ? collectButton(s) : "",
        open: ["studentCard", s.id],
      });
    }, {
      links: btn("ledger", "Payments & receipts", "history"),
      action: (canEditResults() ? btn("collect", "Record payment", "wallet", "", "primary") : ""),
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
