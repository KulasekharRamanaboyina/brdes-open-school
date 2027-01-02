let catalogue,
  universityFilter = "",
  collegeFilter = "";
function useData(data, reset = false) {
  if (reset) universityFilter = collegeFilter = "";
  catalogue = data.me.role === "admin" ? data : null;
  state = data;
  if (!catalogue || (!universityFilter && !collegeFilter)) return;
  const matches = (c) =>
    (!universityFilter || c.university === universityFilter) &&
    (!collegeFilter || +collegeFilter === c.id);
  const ids = new Set(data.colleges.filter(matches).map((c) => c.id));
  const students = data.students.filter((x) => ids.has(x.collegeId));
  const enrolled = new Set(students.map((x) => x.id));
  const records = data.records.filter((x) =>
    x.student ? enrolled.has(x.student) : !x.collegeId || ids.has(x.collegeId),
  );
  state = { ...data, students, records };
}
function choices(options, current) {
  return options
    .map(
      ([v, label]) =>
        '<option value="' +
        esc(v) +
        '" ' +
        (String(v) === String(current) ? "selected" : "") +
        ">" +
        esc(label) +
        "</option>",
    )
    .join("");
}
function institutionDialog() {
  popup("Add college", input("university", "University / Board") + input("college", "College"), "institution", "Save college");
}
function placementFields(x = {}) {
  return input("targetUniversity", "University / Board", "text", x.university || "") +
    input("targetCollege", "College name", "text", x.college || "") +
    hidden("originalPlacement", x.collegeId || "");
}
function resolvePlacement(data) {
  const normalize = (s) => s.trim().toLowerCase();
  const match = catalogue.colleges.find((c) =>
    normalize(c.university) === normalize(data.targetUniversity) &&
    normalize(c.college) === normalize(data.targetCollege) &&
    (c.id === Number(data.originalPlacement) || (!c.archived && !c.universityArchived))
  );
  if (!match) throw Error("Check the university and college names or add the college from the dashboard.");
  data.collegeId = String(match.id);
  delete data.targetUniversity;
  delete data.targetCollege;
  delete data.originalPlacement;
}
function audience(x) {
  if (x.student) return person(x.student)?.name || "Student";
  if (!x.collegeId) return "All students";
  const c = catalogue.colleges.find((c) => c.id === x.collegeId);
  return c.college + " · " + c.university;
}
function admissionRows(students) {
  return students.map(s => `<p><b>${esc(s.name)}</b> &middot; ${esc(s.course)}<br>${esc(s.college)} &middot; ${date(s.admitted)}</p>`).join("") || "<p>No admissions yet.</p>";
}
function proList(members, students) {
  return members.map(m => {
    const group = students.filter(s => s.managerId === m.id);
    return `<details><summary>${esc(m.name)} &middot; ${group.length} admissions</summary>
      ${esc(m.phone)} ${admin ? btn("invite","Send access link","send",m.id,"tiny") : ""}
      ${admissionRows(group)}</details>`;
  }).join("") || "<p>No PROs assigned yet.</p>";
}
function showTeam() {
  const staff = state.team.filter(m => m.role === "staff");
  const direct = state.team.filter(m => m.role === "pro" && m.managerId === state.me.id);
  const students = catalogue.students.filter(s => s.managerId === state.me.id);
  popup("Admissions team", '<div class="team-actions">' +
    btn("member","Add staff","user-plus","","primary") +
    btn("member","Add PRO","user-plus",state.me.id) +
    btn("admit","Add student","user-plus") + "</div>" +
    (direct.length ? '<article class="team-card"><strong>PROs under Admin</strong>' + proList(direct,catalogue.students) + "</article>" : "") +
    (students.length ? '<details class="team-card"><summary>Direct admissions (' + students.length + ')</summary>' + admissionRows(students) + "</details>" : "") +
    staffCards(staff));
}
function staffCards(staff) {
  return staff.map(m => {
      const pros = state.team.filter(p => p.role === "pro" && p.managerId === m.id);
      return `<article class="team-card"><strong>${esc(m.name)}</strong> &middot; ${pros.length} PROs
        <div>${esc(m.phone)} ${btn("invite","Send access link","send",m.id,"tiny")}</div>
        ${proList(pros, catalogue.students)}
        ${btn("member","Add PRO","user-plus",m.id)}</article>`;
    }).join("");
}
function assignmentOptions(role) {
  return state.team.filter(m => m.role === role).map(m => [m.id, m.name + " / " + m.phone]);
}

function assignmentField(label, options, selected) {
  return '<label>' + label + '<select name="managerId">' +
    choices(options, selected) + "</select></label>";
}

function assignStaffField(managerId) {
  const options = admin
    ? [[state.me.id, "Directly under Admin"], ...assignmentOptions("staff")]
    : [[state.me.id, state.me.name + " (you)"]];
  return assignmentField("Assign to Staff", options, managerId);
}

function assignProField(student = null) {
  if (state.me.role === "pro") return "";
  const options = assignmentOptions("pro");
  if (!admin)
    return '<label>Assign to PRO<select required name="managerId">' +
      choices([["", "Select a PRO"], ...options], "") + "</select></label>";
  return assignmentField("Assign to PRO", [
    [state.me.id, "Direct admission by Admin"],
    ...(student ? [["", "Unassigned"]] : []), ...options,
  ], student ? student.managerId ?? "" : state.me.id);
}

function admitStudent() {
  if (state.me.role === "staff" && !state.team.length)
    return toast("Add a PRO to your team before admitting a student.");
  const colleges = state.colleges.filter(c => !c.archived && !c.universityArchived);
  if (admin && !colleges.length) return institutionDialog();
  if (!colleges.length) return toast("Ask Admin to add an active college first.");
  popup("New admission", hidden("kind","Students") + assignProField() +
    input("name","Full name") + input("phone","Mobile number (login)","tel") +
    '<label>University / College<select required name="collegeId">' +
    choices([["","Select college"], ...colleges.map(c => [c.id,c.university+" / "+c.college])],"") +
    "</select></label>" + input("course","Course / programme") +
    input("admitted","Admission date","date",today()) +
    input("admissionNumber","Admission No.","text","",true) +
    input("batch","Batch","text","",true) +
    input("email","Recovery email (optional)","email","",true), "save","Create & invite");
}
const countOf = (n = 0, noun) => n + " " + noun + (n === 1 ? "" : "s");
function peopleDirectory() {
  const {team, students, me} = catalogue;
  const members = new Map(team.map(m => [m.id, m]));
  const staff = team.filter(m => m.role === "staff");
  const pros = team.filter(m => m.role === "pro");
  const totals = new Map();
  const increment = id => totals.set(id, (totals.get(id) || 0) + 1);
  for (const student of students) {
    increment(student.managerId);
    const pro = members.get(student.managerId);
    if (pro?.managerId) increment(pro.managerId);
  }
  const proCounts = new Map();
  for (const pro of pros)
    proCounts.set(pro.managerId, (proCounts.get(pro.managerId) || 0) + 1);

  function entry(person, info, detail) {
    return `<li><strong>${esc(person.name)}</strong><span>${esc(info)}</span><span>${esc(detail)}</span></li>`;
  }
  function column(title, symbol, people, renderPerson) {
    return `<article><h3>${icon(symbol)}${title}<b>${people.length}</b></h3>
      <ul aria-label="${title}">${people.map(renderPerson).join("")}</ul>
      <p ${people.length ? "hidden" : ""}>${people.length ? "No matches" : "None added yet"}</p></article>`;
  }
  const panels = [];
  panels.push(column("Staff", "users", staff, m =>
    entry(m, m.phone, countOf(proCounts.get(m.id), "PRO") + " / " + countOf(totals.get(m.id), "student"))));
  panels.push(column("PROs", "user-check", pros, m => {
    const owner = members.get(m.managerId);
    return entry(m, m.phone, (owner ? "Staff: " + owner.name : "Under Admin") + " / " + countOf(totals.get(m.id), "student"));
  }));
  panels.push(column("Students", "graduation-cap", students, s => {
    const pro = members.get(s.managerId);
    const owner = pro ? "PRO: " + pro.name : s.managerId === me.id ? "Direct admission by Admin" : "Unassigned";
    return entry(s, [s.admissionNumber, s.course, s.college].filter(Boolean).join(" / "),
      [owner, s.admitted && date(s.admitted)].filter(Boolean).join(" / "));
  }));
  return `<section class="directory"><div class="directory-heading">
    <h3>School directory</h3>
    ${searchBox("Search directory", "Search by name or details")}
    </div><div class="people-columns">${panels.join("")}</div></section>`;
}

function searchDirectory(input) {
  const query = input.value.trim().toLowerCase();
  for (const list of input.closest(".directory").querySelectorAll("ul")) {
    let visible = 0;
    for (const item of list.children) {
      item.hidden = !item.textContent.toLowerCase().includes(query);
      if (!item.hidden) visible++;
    }
    list.nextElementSibling.hidden = visible > 0;
  }
}
function adminSection(section) {
  if (section === "Permissions") return permissionsPage();
  if (section === "Announcements")
    return announcementPage();

  if (section === "Institutions") {
    const groups = new Map();
    for (const c of catalogue.colleges) {
      if (!groups.has(c.university)) groups.set(c.university, []);
      groups.get(c.university).push(c);
    }
    return btn("institution", "Add college", "plus", "", "primary") +
      ([...groups].map(([university, colleges]) =>
        '<article class="team-card"><h3>' + esc(university) + "</h3>" +
        colleges.map(c => "<p>" + esc(c.college) +
          (c.archived || c.universityArchived ? pill("Archived", false) : "") + "</p>").join("") +
        "</article>").join("") || "<p>No colleges added yet.</p>");
  }

  const isStaff = section === "Staff";
  const { team, students, me } = catalogue;
  const inTeam = (m) => team.filter((p) => p.role === "pro" && p.managerId === m.id);
  const studentsOf = (members) => students.filter((s) => members.some((m) => m.id === s.managerId)).length;
  const owner = !isStaff && scope.startsWith("staff:") && team.find((m) => m.id === +scope.slice(6));
  const members = owner ? inTeam(owner) : team.filter((m) => m.role === section.toLowerCase());
  return peoplePage(isStaff ? "Staff" : "PROs", members, (m) => {
    const pros = isStaff ? inTeam(m) : [];
    const count = studentsOf([m, ...pros]);
    const manager = team.find((s) => s.id === m.managerId);
    return personItem(m, {
      line: m.phone,
      info: isStaff ? [countOf(pros.length, "PRO"), countOf(count, "student")]
        : [m.managerId === me.id ? "Under Admin" : "Staff: " + (manager?.name || "—"), countOf(count, "student")],
      brief: [isStaff && countOf(pros.length, "PRO"), countOf(count, "student")].filter(Boolean).join(" · "),
      badge: pill(m.ready ? "Active" : "Not set up", m.ready),
      quiet: m.ready,
      actions: (isStaff
        ? (pros.length ? btn("viewStaff", "View PROs", "user-check", m.id) : "") + btn("member", "Add PRO", "user-plus", m.id)
        : count ? btn("viewPro", "View students", "graduation-cap", m.id) : "") +
        (isStaff ? "" : btn("assignPro", "Change staff", "user-cog", m.id)) +
        btn("invite", "Send access link", "send", m.id, "tiny"),
    });
  }, {
    action: btn("member", isStaff ? "Add staff" : "Add PRO", "user-plus", isStaff ? "" : owner?.id || me.id, "primary"),
    chips: owner ? '<div class="filter-chips">' + btn("nav", "All PROs", "arrow-left", "PRO") + "<span>Staff: " + esc(owner.name) + "</span></div>" : "",
  });
}
function permissionsPage() {
  const roles = {
    staff:{name:"Staff", scope:"Manages their own team of PROs.", levels:[
      ["Full access","Add PROs, admit students, record fee payments, enter results and view their team's students.",["createPro","viewStudents","createStudent"]],
      ["View only","See their team, students, fees and results, without adding anyone.",["viewStudents"]],
      ["No student access","See only their assigned PROs.",[]]
    ]},
    pro:{name:"PRO", scope:"Handles their own admissions.", levels:[
      ["Full access","Admit and view students, record their fee payments, enter results, and delete those who passed all examinations with no fees due.",["viewStudents","createStudent"]],
      ["View only","See their students, fees and results, without admitting anyone.",["viewStudents"]],
      ["No student access","Sign in only.",[]]
    ]},
    student:{name:"Student", scope:"Uses their own profile, fees and downloads.", levels:[
      ["Full access","Update personal details and manage documents.",["editPersonal","manageDocuments"]],
      ["View only","See their information, without changing details or documents.",[]]
    ]}
  };
  const labels = {
    createPro:"add PROs",
    viewStudents:"view student list",
    createStudent:"admit students",
    editPersonal:"edit personal details",
    manageDocuments:"manage documents"
  };
  return `<p>Choose one access level for each role. Changes apply to everyone with that role as soon as you save.</p>
    <article class="team-card"><h3>Admin</h3><p>Full access to school records, payments and settings. This role is fixed.</p></article>
    <div class="permission-grid">${Object.entries(roles).map(([role,{name,scope,levels}]) => {
      const enabled = Object.keys(state.permissions[role]).filter(key => state.permissions[role][key]);
      const matches = keys => keys.length === enabled.length && keys.every(key => enabled.includes(key));
      // Combinations saved before access levels existed stay visible and unchanged.
      const options = levels.some(level => matches(level[2])) ? levels :
        [...levels, ["Custom (current)", "Can only: " + enabled.map(key => labels[key]).join(", ") + ".", enabled]];
      return `<article><h3>${name}</h3><p>${scope}</p>
        <form id="permissions-${role}" data-action="permissions">
        ${hidden("role",role)}
        <fieldset><legend>${name} access level</legend>
        ${options.map(([title,detail,keys]) =>
          `<label><input type="radio" name="level" value="${keys.join(",")}" ${matches(keys) ? "checked" : ""}><span><strong>${title}</strong><small>${detail}</small></span></label>`
        ).join("")}</fieldset>
        <button class="primary" type="submit">Save ${name} access</button>
        </form></article>`;
    }).join("")}</div>`;
}
