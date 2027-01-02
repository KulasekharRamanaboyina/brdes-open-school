const $ = (s) => document.querySelector(s),
  main = $("main"),
  modal = $("dialog");
// The preloader stays until the first page is drawn, so a slow connection never shows a blank screen.
const finishIntro = (() => {
  const intro = $("#school-intro"),
    status = $(".intro-status"),
    say = (text) => {
      // Phones show the status only from here on.
      intro.classList.add("slow");
      status.textContent = text;
    };
  const waits = [
    setTimeout(() => say("Still connecting. Please wait…"), 5000),
    setTimeout(() => {
      say("This is taking longer than usual. Check your internet connection.");
      const retry = document.createElement("button");
      retry.type = "button";
      retry.textContent = "Try again";
      retry.onclick = () => location.reload();
      intro.append(retry);
    }, 15000),
  ];
  return () => {
    waits.forEach(clearTimeout);
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches,
      leave = () => {
        intro.classList.add("ready");
        intro.onclick = () => intro.remove();
        setTimeout(() => intro.remove(), still ? 0 : 650);
      };
    // Let the entrance finish on fast connections instead of flashing past.
    setTimeout(leave, still ? 0 : Math.max(0, 1000 - performance.now()));
  };
})();
const esc = (v) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const icon = (n) => '<i data-lucide="' + n + '"></i>',
  logo = '<span class="seal"><img src="/logo-small.webp" alt="BRDES"></span>';
const money = (n) =>
    "₹" +
    (n / 100).toLocaleString("en-IN", {
      minimumFractionDigits: n % 100 ? 2 : 0,
      maximumFractionDigits: 2,
    }),
  date = (d) =>
    d
      ? new Date(d + "T12:00").toLocaleDateString("en-IN", {
          day: "numeric",
          month: "short",
          year: "numeric",
        })
      : "—";
const draw = () => lucide.createIcons();
let state,
  admin,
  page = "Dashboard",
  filter = "",
  scope = "",
  timer,
  reset = location.hash.slice(7),
  paused = false;
if (reset) history.replaceState(null, "", "/");
function toast(s) {
  if (modal.open) {
    let error = modal.querySelector(".error") || document.createElement("p");
    error.className = "error";
    error.textContent = s;
    modal.append(error);
    error.scrollIntoView();
    return;
  }
  $("#toast").textContent = s;
  clearTimeout(timer);
  timer = setTimeout(() => ($("#toast").textContent = ""), 5000);
}
async function api(action, data = {}) {
  const res = await fetch("/api/" + action, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  const json = await res.json();
  if (res.status === 401) {
    state = null;
    modal.close();
    login();
  }
  if (!res.ok) throw Error(json.error);
  return json;
}
function filePicker(id, accept, hint, multiple = false) {
  return `<label class="file-picker">
 <span class="file-surface">
 <input type="file" id="${id}" ${multiple ? "multiple" : "required"} accept="${accept}" aria-label="${multiple ? "Attach files" : "Choose file"}" aria-describedby="${id}-hint">
 <span class="choose-file">${icon("upload")}<span>Choose file</span></span>
 <span class="file-info" aria-live="polite">No file selected</span>
 </span>
 <span id="${id}-hint" class="file-hint">${hint}</span></label>`;
}
document.addEventListener("change", (e) => {
  const surface = e.target.closest(".file-surface");
  if (!surface) return;
  const { files } = e.target;
  const file = files[0];
  const size = [...files].reduce((sum, f) => sum + f.size, 0);
  surface.querySelector(".choose-file span").textContent = file
    ? "Change file"
    : "Choose file";
  surface.querySelector(".file-info").textContent = file
    ? [...files].map((f) => f.name).join(", ") +
      " · " +
      (size >= 1048576
        ? (size / 1048576).toFixed(1) + " MB"
        : Math.ceil(size / 1024) + " KB")
    : "No file selected";
  surface.classList.toggle("picked", !!file);
});
function input(
  name,
  label,
  type = "text",
  value = "",
  optional = false,
  placeholder = "",
) {
  return (
    "<label>" +
    label +
    '<span class="control">' +
    (type === "tel"
      ? icon("phone")
      : type === "email"
        ? icon("mail")
        : type === "password"
          ? icon("lock-keyhole")
          : "") +
    '<input name="' +
    name +
    '" type="' +
    type +
    '" value="' +
    esc(value) +
    '" ' +
    (optional ? "" : "required") +
    ' placeholder="' +
    esc(placeholder) +
    '" ' +
    (type === "number" ? 'min="0" step="0.01"' : 'maxlength="500"') +
    ">" +
    (type === "password"
      ? '<button type="button" data-act="eye" aria-label="Toggle password">' +
        icon("eye") +
        "</button>"
      : type === "date"
        ? '<button type="button" data-calendar aria-haspopup="dialog" aria-label="Choose ' +
          esc(label) +
          '">' +
          icon("calendar-days") +
          "</button>"
        : "") +
    "</span></label>"
  );
}
function login(mode = "login") {
  rangeFrom = rangeTo = "";
  dateDrill = false;
  catalogue = null;
  const forgot = mode === "forgot",
    setup = mode === "reset";
  main.className = "entry";
  main.innerHTML = `<section class="scene">${logo}<h2>BRDES Open School</h2><p>Bhanodaya Rural Development and<br>Educational Society</p><img class="campus" alt="" src="/campus.svg"></section>
 <section class="access"><form id="${mode}"><div class="eyebrow"><b></b> ADMISSIONS PORTAL</div>
 <h1>${forgot ? "Reset password" : setup ? "Set your password" : "Welcome back"}</h1>
 <p>${forgot ? "Enter your mobile number. If you have a recovery email, check it for a reset link. Otherwise contact your administrator." : setup ? "Choose a password with at least 10 characters." : "Sign in to access your dashboard."}</p>
 ${setup ? "" : input("phone", "Mobile number", "tel", "", false, "Enter 10-digit mobile number")}
 ${forgot ? "" : input("password", setup ? "New password" : "Password", "password", "", false, "Enter your password")}
 ${!forgot && !setup ? '<button type="button" class="link right" data-act="forgot">Forgot password?</button>' : ""}
 <button class="primary wide">${forgot ? "Send reset link" : setup ? "Save password" : "Sign in"} ${icon("arrow-right")}</button>
 ${forgot || setup ? '<button class="link" type="button" data-act="login">Back to sign in</button>' : "<aside>" + icon("info") + "<span>Need an account? Contact your admissions coordinator for login details.</span></aside>"}
 </form><footer>${icon("shield-check")} Secure access for all school accounts</footer></section>`;
  draw();
}
// Filled silhouettes use transparent cutouts so they work on either glass tint.
const icons = {
  Dashboard:
    '<rect x="2" y="2" width="9" height="11" rx="2.4"/><rect x="13" y="2" width="9" height="7" rx="2.4"/><rect x="2" y="15" width="9" height="7" rx="2.4"/><rect x="13" y="11" width="9" height="11" rx="2.4"/>',
  Students:
    '<circle cx="9" cy="8" r="4.5"/><path d="M1 19c0-3.4 3.6-5 8-5s8 1.6 8 5v.5c0 1-.8 1.5-1.6 1.5H2.6C1.7 21 1 20.5 1 19.5zM14.7 5.3a4 4 0 1 1-.4 6.6 6.4 6.4 0 0 0 .4-6.6M16 14q7 0 7 5 0 1.5-1.7 1.5h-2.5c.6-3.1-.7-5.1-2.8-6.5"/>',
  Fees: '<path d="M2 7c0-1.6 1-2.8 2.6-3.1L17 1.8q2-.3 2 1.6V5H6a1 1 0 0 0 0 2h13q3 0 3 3v1h-5a4 4 0 0 0 0 8h5q-.3 3-3 3H5q-3 0-3-3zm15 6a2 2 0 1 0 0 4h6v-4zm0 1a1 1 0 1 1 0 2 1 1 0 1 1 0-2"/>',
  Profile:
    '<circle cx="12" cy="7.5" r="5.5"/><path d="M2 20c0-4 5-5.5 10-5.5S22 16 22 20q0 2-2 2H4q-2 0-2-2"/>',
};
const adminMenu = ["Dashboard", "Staff", "PRO", "Students", "Fees", "Announcements"];
const adminIcons = {
  Results: '<path d="M8 1h8v2h3a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3zm3 16 7-7-2-2-5 5-3-3-2 2z"/>',
  Staff: icons.Students,
  Students: '<path d="M1 8 12 3l11 5-11 5zM5 12l7 3 7-3v5q-7 6-14 0zM21 11l2-1v9h-2z"/>',
  PRO: '<circle cx="9" cy="7" r="5"/><path d="M1 22v-3a8 6 0 0 1 16 0v3zM15 9l2-2 2 2 3-4 2 2-5 6z"/>',
  Announcements: '<path d="M2 8h5l13-6v20L7 16H2zm2 9h4l2 5H6z"/>',
};
function menuLabel(k) {
  return admin && k === "Fees" ? "Fee Payments" : labels[k] || k;
}
// Short names shown under the icons in the phone menu.
const dockLabels = { Dashboard: "Home", Fees: "Fees", Announcements: "Notices", Profile: "Profile" };
function tab(k) {
  const label = menuLabel(k);
  return `<button type="button" data-act="nav" data-id="${k}" data-short="${dockLabels[k] || k}" class="${page === k ? "active" : ""}" aria-label="${label}"><svg viewBox="0 0 24 24" fill="currentColor" fill-rule="evenodd" aria-hidden="true">${adminIcons[k] || icons[k]}</svg><span>${label}</span></button>`;
}
const accountIcons = {
  account: icons.Profile,
  password:
    '<path d="M14 2a8 8 0 0 0-7.5 10.8L1 18.3V23h5v-3h3v-3l1.2-1.2A8 8 0 1 0 14 2zm3 3.5a2 2 0 1 1 0 4 2 2 0 1 1 0-4"/>',
  logout:
    '<path d="M5 2h7a2 2 0 0 1 2 2v5H9a3 3 0 0 0 0 6h5v5a2 2 0 0 1-2 2H5a3 3 0 0 1-3-3V5a3 3 0 0 1 3-3zm4 9h10l-2.5-2.5A1.1 1.1 0 0 1 18 7l4.5 4.3a1 1 0 0 1 0 1.4L18 17a1.1 1.1 0 0 1-1.5-1.5L19 13H9a1 1 0 0 1 0-2"/>',
  mobile:
    '<path d="M7 1h10q3 0 3 3v16q0 3-3 3H7q-3 0-3-3V4q0-3 3-3zm2 18v2h6v-2z"/>',
};
const labels = {
  Permissions: "Roles & Permissions",
  Fees: "Fee details",
  Profile: "My profile",
};
const btn = (act, label, ic, id = "", cl = "") =>
  `<button type="button" data-act="${act}" data-id="${id}" class="${cl}" aria-label="${label}">${accountIcons[act] ? `<svg viewBox="0 0 24 24" fill="currentColor" fill-rule="evenodd" aria-hidden="true">${accountIcons[act]}</svg>` : icon(ic)}<span>${label}</span></button>`;
// Phones show overdue amounts in red.
const lateNote = (note) => /^₹.* overdue$|^Overdue since/.test(note) ? " late" : "";
const rows = k => state.records.filter(x => x.kind === k);
const person = (id) => state.students.find((s) => s.id === id);
const today = () =>
  new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Kolkata" });
const pill = (s, ok) =>
  '<small class="' + (ok ? "ok" : "") + '">' + esc(s) + "</small>";
function setupDock() {
  const tabs = $(".tabs");
  tabs.querySelector(".active")?.setAttribute("aria-current", "page");
  const buttons = [...tabs.children];
  const mobile = matchMedia("(max-width:760px)");
  tabs.onkeydown = (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (step && mobile.matches) {
      e.preventDefault();
      buttons[
        (buttons.indexOf(e.target) + step + buttons.length) % buttons.length
      ].focus();
    }
  };
}
function render() {
  admin = state.me.role === "admin";
  const team = isTeam();
  if (team && !teamMenu().includes(page)) page = "Dashboard";
  const me = state.me,
    nav = admin ? adminMenu : team ? teamMenu() : Object.keys(icons).filter(k => k !== "Students");
  const alerts = admin || team
    ? []
    : [
        // Announcements come first so unpaid fees do not hide them.
        ...state.notices
          .filter((n) => n.announcement && !n.seen)
          .map((n) => n.title + " · " + n.body),
        ...rows("Fees")
          .filter((x) => x.total > x.paid)
          .map(
            (x) =>
              x.title +
              " • " +
              money(x.total - x.paid) +
              " due " +
              date(x.date),
          ),
      ];
  main.className = "app";
  main.innerHTML = `<nav aria-label="School navigation"><div class="brand">${logo}<strong>BRDES<em>Open School</em></strong></div><div class="tabs">${nav.map(tab).join("")}</div>
 ${admin || team ? "" : `<div class="bottom">${btn("password", "Change password", "key-round")}${btn("logout", "Sign out", "log-out")}</div>`}</nav>
 <section class="work"><header><span class="mobile-brand">${logo}</span><h2>${menuLabel(page)}</h2>${admin || team ? "" : bell()}<button type="button" data-act="account" aria-label="My account">${avatar(me)}<span>${admin ? "Admin" : esc(me.name.split(" ")[0])}</span></button></header>
 ${alerts.length ? `<div class="alert">${btn("notices", "View notifications", "megaphone", "", "tiny")}<div><span style="animation-duration:${Math.max(14, alerts.join("").length / 10)}s;animation-play-state:${paused ? "paused" : "running"}">${esc(alerts.join("　　 •　　 "))}</span></div>${btn("pause", paused ? "Play" : "Pause", paused ? "play" : "pause", "", "tiny")}</div>` : ""}
 <div class="content" data-page="${page}"></div></section>`;
  content();
  setupDock();
}
function content() {
  if (isTeam()) {
    // An older server still running after an update does not send fee records.
    $(".content").innerHTML = state.records ? teamPage() :
      "<article><h3>Portal update pending</h3><p>The portal was updated but not restarted. Ask Admin to restart it, then refresh this page.</p></article>";
    draw();
    return;
  }
  if (admin && ["Staff", "PRO", "Announcements", "Institutions", "Permissions"].includes(page)) {
    $(".content").innerHTML = state.sample
      ? btn("dataset", "Back to live data", "undo-2", "", "primary")
      : adminSection(page);
    draw();
    return;
  }
  const dashboard = admin && page === "Dashboard";
  const transactions = dashboard ? dashboardPayments() : [];
  const me = state.me,
    students = dashboard
      ? state.students.filter((x) => inPeriod(x.admitted))
      : state.students,
    fees = rows("Fees").filter(x => !dashboard || inPeriod(x.date));
  const total = (list, value) => list.reduce((sum, x) => sum + value(x), 0);
  const due = (x) => x.total - x.paid;
  const billed = total(fees, (x) => x.total);
  const unpaid = fees.filter((x) => due(x) > 0);
  const overdue = total(unpaid.filter((x) => x.date < today()), due);
  const joined = students.filter((x) => x.admitted?.slice(0, 7) === today().slice(0, 7)).length;
  const next = unpaid.map((x) => x.date).sort()[0];
  const stats = admin
    ? [
        [students.length, "Students", joined + " joined this month"],
        [
          money(total(transactions, (x) => x.amount)),
          "Fees collected",
          transactions.length + (transactions.length === 1 ? " payment" : " payments"),
        ],
        [
          money(total(fees, due)),
          "Outstanding",
          overdue ? money(overdue) + " overdue" : "Nothing overdue",
        ],
        [students.filter((x) => x.deletable).length, "Ready to delete", "Passed, no fees due"],
      ]
    : [
        [
          money(me.balance),
          "Outstanding",
          !next ? "All fees are clear" : next < today() ? "Overdue since " + date(next) : "Next due " + date(next),
        ],
        [me.certificate ? "Received" : "Pending", "Certificate", me.certificate ? date(me.certificate) : "View your profile"],
      ];
  const targets = admin
    ? [
        ["Students"],
        ["Fees", "Collected"],
        ["Fees", "Outstanding"],
        ["Students", "Deletable"],
      ]
    : [
        ["Fees", "Outstanding"],
        ["Profile"],
      ];
  const panel = (k, list) =>
    `<article><div class="line"><h3>${labels[k] || k}</h3>${btn("nav", "View all", "arrow-up-right", k, "link")}</div>${
      list
        .slice(0, 4)
        .map((x) => row(k, x, true))
        .join("") ||
      (admin && !state.sample
        ? btn("quick", "Add " + singular[k], "plus", k, "quick")
        : "<p>" +
          {
            Fees: "All fees are clear.",
          }[k] +
          "</p>")
    }</article>`;
  $(".content").innerHTML =
    page === "Dashboard"
      ? `
 <div class="hero"><div><h2>${admin ? (state.sample ? "Sample data (read only)" : "Admissions overview") : "Welcome, " + esc(me.name.split(" ")[0]) + "!"}</h2><p>${admin ? periodLabel() : esc(me.course) + " · Student #" + me.id + " / " + date(today())}</p>${admin && !state.sample ? '<div class="hero-actions">' + btn("quick", "Add student", "user-plus", "Students") + btn("quick", "Add fee", "wallet", "Fees") + btn("compose", "Announce", "megaphone") + "</div>" : ""}</div><img src="/campus.svg" alt=""></div>
 ${admin ? periodControls() : ""}
 <div class="stats">${stats.map(([v, l, note], i) => `<button class="metric" data-act="nav" data-id="${targets[i][0]}" data-scope="${targets[i][1] || ""}">${icon((admin ? ["users", "wallet", "clock", "user-round-check"] : ["wallet", "award"])[i])}<strong>${v}</strong>${l}<span class="note${lateNote(note)}">${note}</span>${icon("arrow-up-right")}</button>`).join("")}</div>
 ${admin ? "" : serviceLinks()}
 <div class="grid ${admin ? "" : "student-grid"}">${
   admin
     ? metrics(students, transactions) + analytics(students, fees)
     : panel("Fees", unpaid) +
       `<div class="stack">${completion(me, true)}<article class="placement"><b>${esc(me.university || "University pending")}</b><p>${esc(me.college || "College pending")}</p></article></div>`
 }
 ${admin && state.sample ? panel("Students", students) : ""}</div>
 ${admin && !state.sample ? peopleDirectory() : ""}`
      : page === "Profile"
        ? completion(me) +
          "<article><h3>Application & admission</h3>" +
          trackingInfo(me) +
          btn("downloads", "Downloads", "download", "", "quick") +
          "</article>" +
          documentsPanel(me) +
          profile(me)
        : listBar(
            searchBox("Search", "Search " + page.toLowerCase(), filter),
            state.sample ? "" : page === "Fees" ? feeTools() : admin ? btn("team", "Admissions team", "users") : "",
            admin && !state.sample ? btn("add", "Add " + singular[page], "plus", "", "primary") : "",
          ) +
          filterChips(listFilters[page]) +
          (scope && !listFilters[page][scope] && !scope.startsWith("pro:")
            ? btn("clear", esc(scope) + " · Clear filter", "x", "", "chip") : "") +
          '<ul id="list" class="people-list" aria-label="' + menuLabel(page) + '"></ul>';
  if (admin && page !== "Dashboard") {
    const context = [
      dateDrill && periodLabel(),
      state.sample && "Sample · Read only",
      universityFilter,
      collegeFilter &&
        catalogue.colleges.find((c) => c.id === +collegeFilter)?.college,
    ].filter(Boolean);
    if (context.length)
      $(".content").insertAdjacentHTML(
        "afterbegin",
        btn("nav", esc(context.join(" · ")), "arrow-left", "Dashboard", "chip"),
      );
  }
  if ($("#list")) list();
  draw();
}
const empty = "<p>No records to display.</p>",
  singular = { Students: "student", Fees: "fee" };
function profile(x) {
  return (
    "<article>" +
    avatar(x, true) +
    "<h3>" +
    esc(x.name) +
    "</h3>" +
    Object.entries({
      "Student ID": Math.abs(x.id),
      "Father's name": x.fatherName,
      "Mobile number": x.phone,
      "College name": x.college,
      "University / Board": x.university,
      "Admission No.": x.admissionNumber,
      "Admission year": x.admitted?.slice(0, 4),
      "Fee balance": money(x.balance),
      Status: lifeOf(x),
      "Admission date": date(x.admitted),
      Email: x.email,
      Batch: x.batch,
      Course: x.course,
      "Group of study": x.studyGroup,
      "Date of birth": date(x.dob),
      Address: x.address,
      "All examinations passed": x.examsPassed ? "Yes" : "No",
      "Certificate received": date(x.certificate),
    })
      .map(
        ([k, v]) =>
          '<div class="line field"><span>' +
          k +
          "</span><b>" +
          esc(v || "—") +
          "</b></div>",
      )
      .join("") +
    "</article>"
  );
}
function list() {
  const data = page === "Students" ? state.students : rows(page);
  $("#list").innerHTML =
    data
      .filter(
        (x) =>
          !dateDrill ||
          inPeriod(
            page === "Students"
              ? scope === "Certified"
                ? x.certificate
                : x.admitted
              : x.date,
          ),
      )
      .filter(matchesScope)
      .filter((x) =>
        [
          x.name,
          x.phone,
          x.fatherName,
          x.email,
          x.course,
          x.admissionNumber,
          x.batch,
          x.studyGroup,
          x.university,
          x.college,
          x.title,
          x.details,
          x.date,
          person(x.student)?.name,
          page === "Students" ? lifeOf(x) : "",
          x.id,
        ]
          .join(" ")
          .toLowerCase()
          .includes(filter.toLowerCase()),
      )
      .map((x) => listItem(page, x))
      .join("") || '<li class="list-empty">Nothing to show here.</li>';
  draw();
}
function listItem(k, x) {
  const open = ["detail", x.id, k];
  const tools = admin && !state.sample
    ? (k === "Students" ? btn("invite", "Send access link", "send", x.id, "tiny") : "") +
      btn("edit", "Edit", "pencil", x.id, "tiny") + btn("delete", "Delete", "trash-2", x.id, "tiny danger")
    : "";
  if (k === "Fees") {
    const payer = admin ? person(x.student) : null;
    const text = feeText(x);
    return personItem(payer || x, {
      ...text,
      ...(payer ? {} : { name: x.title, line: text.info.shift(), brief: text.brief.split(" · ").pop(), mark: "" }),
      badge: feePill(x), actions: tools, open,
    });
  }
  const pro = state.team?.find((m) => m.id === x.managerId);
  return personItem(x, {
    line: ["#" + Math.abs(x.id), x.course].filter(Boolean).join(" · "),
    info: [x.college, [x.phone, pro && "PRO: " + pro.name].filter(Boolean).join(" · ")],
    brief: [x.course, x.college].filter(Boolean).join(" · "),
    badge: pill(lifeOf(x), lifeOf(x) === "Active"), quiet: lifeOf(x) === "Active", actions: tools, open,
  });
}
function row(k, x, compact = false) {
  const student = k === "Students",
    fee = k === "Fees";
  const subtitle = student
    ? [
        "#" + Math.abs(x.id),
        x.course,
        x.phone,
      ]
    : [
        admin ? audience(x) : "",
        date(x.date),
        x.details,
      ];
  const status = student
    ? pill(lifeOf(x), lifeOf(x) === "Active")
    : fee
      ? pill(
          x.total === x.paid ? "Paid" : money(x.total - x.paid) + " due",
          x.total === x.paid,
        )
      : "";
  return `<div class="record"><button class="detail" data-act="detail" data-id="${x.id}" data-kind="${k}">${student ? avatar(x) : ""}<div><b>${esc(x.title || x.name)}</b><p>${esc(subtitle.filter(Boolean).join(" · "))}</p>${fee ? "<p>" + money(x.paid) + " paid of " + money(x.total) + "</p>" : ""}</div>${status}${icon("chevron-right")}</button>
 ${admin && !state.sample && !compact ? '<div class="actions">' + (student ? btn("invite", "Send access link", "send", x.id, "tiny") : "") + btn("edit", "Edit", "pencil", x.id, "tiny") + btn("delete", "Delete", "trash-2", x.id, "tiny") + "</div>" : ""}</div>`;
}
function popup(title, html, action = "", submit = "Save") {
  modal.innerHTML =
    '<div class="line"><h3>' +
    title +
    "</h3>" +
    btn("close", "Close", "x", "", "tiny") +
    "</div>" +
    (action
      ? '<form id="' +
        action +
        '">' +
        html +
        '<button class="primary wide">' +
        submit +
        "</button></form>"
      : html);
  if (!modal.open) modal.showModal();
  draw();
}
function edit(id) {
  if (page === "Students" && !catalogue.colleges.length) {
    institutionDialog();
    return;
  }
  const k = page,
    x =
      (k === "Students"
        ? person(id)
        : state.records.find((x) => x.id === id)) || {};
  const field = (n, l, t = "text", opt = false) =>
    input(n, l, t, x[n] ?? "", opt);
  const select = (n, l, opts) =>
    "<label>" +
    l +
    '<select required name="' +
    n +
    '">' +
    opts
      .map(
        ([v, s]) =>
          '<option value="' +
          v +
          '" ' +
          (v === x[n] ? "selected" : "") +
          ">" +
          esc(s) +
          "</option>",
      )
      .join("") +
    "</select></label>";
  let html =
    '<input type="hidden" name="kind" value="' +
    k +
    '"><input type="hidden" name="id" value="' +
    id +
    '">';
  if (k === "Students")
    html +=
      photoPicker(x) +
      assignProField(id ? x : null) +
      field("name", "Full name") +
      field("fatherName", "Father's name", "text", true) +
      field("phone", "Mobile number (login)", "tel") +
      placementFields(x) +
      field("admissionNumber", "Admission No.", "text", true) +
      input(
        "admitted",
        "Admission date",
        "date",
        id ? x.admitted || "" : today(),
        true,
      ) +
      academicField("batch", "Batch", "Batch", x.batch || "", true) +
      field("course", "Course / programme") +
      input(
        "studyGroup",
        "Group of study",
        "text",
        x.studyGroup ?? "",
        true,
        "e.g. MPC or Computer Applications",
      ) +
      field("email", "Recovery email (optional)", "email", true) +
      field("dob", "Date of birth", "date", true) +
      field("address", "Address", "text", true) +
      field("certificate", "Certificate received on", "date", true) +
      '<label>All examinations passed<select name="examsPassed">' +
      choices([["0", "No"], ["1", "Yes"]], x.examsPassed || 0) +
      "</select></label><p>When this is Yes and no fees are due, the student's PRO can delete the account. It is never deleted automatically.</p>";
  else {
    html +=
      select("student", "Student", [["", "Select student"], ...state.students.map(s => [s.id, s.name + " #" + s.id])]) + field("title", "Title") + field("date", "Due date", "date");
      html +=
        input("total", "Total (₹)", "number", (x.total || 0) / 100) +
        (id
          ? "<p>Paid " +
            money(x.paid) +
            ". Open the fee to record another instalment.</p>"
          : input("paid", "Initial payment (₹)", "number", 0) +
            input("paidOn", "Payment date", "date", today()) +
            dropdown("method", "Method", [
              "Cash",
              "UPI",
              "Bank transfer",
              "Card",
              "Other",
            ]) +
            input("reference", "Reference", "text", "", true));
    html += field("details", "Details", "text", true);
  }
  popup(
    (id ? "Edit " : "Add ") + singular[k],
    html,
    "save",
    !id && k === "Students" ? "Create & invite" : "Save",
  );
}
async function refresh() {
  useData(await api("data"), !state);
  render();
}
function delivery(res) {
  if (res.sent) toast("Access link sent by email.");
  if (res.link)
    popup(
      "Share access link",
      '<p>Email unavailable. Share this one-time link privately with the account holder. It expires in 24 hours.</p><input readonly value="' +
        esc(res.link) +
        '">' +
        btn("copy", "Copy link", "copy", "", "primary"),
    );
}
document.oninput = (e) => {
  if (e.target.matches(".directory input")) return searchDirectory(e.target);
  if (e.target.matches("#collect [name=payer]")) return findPayers();
  if (e.target.type === "search") {
    filter = e.target.value;
    list();
  }
};
document.onclick = async (e) => {
  const el = e.target.closest("button[data-act]");
  if (!el) return;
  const { act, id } = el.dataset;
  try {
    if (act === "team") return showTeam();
    if (act === "admit") return admitStudent();
    if (act === "studentCard") return studentCard(id);
    if (act === "collect") return collectDialog(id);
    if (act === "choosePayer") return choosePayer(id);
    if (act === "more") return showMore(el);
    if (act === "clearSearch") {
      const field = el.parentElement.querySelector("input");
      field.value = "";
      field.dispatchEvent(new Event("input", { bubbles: true }));
      return field.focus();
    }
    if (act === "viewStaff") {
      modal.close();
      page = "PRO";
      scope = "staff:" + id;
      return render();
    }
    if (act === "viewPro") {
      modal.close();
      page = "Students";
      scope = "pro:" + id;
      return render();
    }
    if (act === "member") return popup(id ? "Add PRO" : "Add staff",
      hidden("role", id ? "pro" : "staff") + (id ? assignStaffField(id) : "") +
      input("name","Full name") + input("phone","Mobile number (login)","tel"),
      "teamMember","Create & invite");
    if (act === "assignPro") return popup("Change staff",
      hidden("id", id) + assignStaffField(state.team.find(m => m.id === +id).managerId),
      "assignPro", "Save");
    if (act === "periodPreset") return presetPeriod(id);
    if (act === "applyPeriod" || act === "resetPeriod")
      return applyPeriod(act === "resetPeriod");
    if (
      admin &&
      page === "Dashboard" &&
      el.classList.contains("metric") &&
      el.dataset.scope === "Collected"
    )
      return ledger(true);
    if (act === "choosePhoto" || act === "removePhoto") {
      handlePhotoButton(act);
      return;
    }
    if (act === "eye") {
      const i = el.previousElementSibling;
      i.type = i.type === "password" ? "text" : "password";
      return;
    }
    if (act === "copy") {
      await navigator.clipboard.writeText(modal.querySelector("input").value);
      modal.close();
      toast("Copied");
      return;
    }

    modal.close();
    if (act === "purgeCard") {
      const d = state.documents.find((x) => x.id === +id);
      return popup(
        "Remove unsafe copy?",
        hidden("id", d.id) +
          hidden("version", d.updated) +
          "<p>This deletes the current Aadhaar file from the portal. The student will need to upload a masked copy. Existing backups expire separately.</p>",
        "purgeCard",
        "Remove document",
      );
    }
    if (act === "backups") {
      const b = state.backup;
      return popup(
        "Encrypted backups",
        "<p>" +
          b.count +
          " of 14 snapshots retained</p><p>Latest backup · " +
          (b.last ? new Date(b.last).toLocaleString("en-IN") : "None yet") +
          "</p><p>" +
          (b.error
            ? "Backup failed. Check server storage and permissions."
            : b.active
              ? "Backup in progress."
              : "Automatic backup every 24 hours while the server is running.") +
          "</p><p>Restoration requires the server recovery key and a new directory.</p>",
        b.active ? "" : "backup",
        "Create backup now",
      );
    }
    if (
      [
        "tracking",
        "downloads",
        "support",
        "ask",
        "answer",
        "services",
        "setTrack",
        "publishFile",
        "withdrawFile",
      ].includes(act)
    )
      return serviceAction(act, id);
    if (
      ["personal", "uploadDoc", "replaceDoc", "deleteDoc", "viewDoc"].includes(
        act,
      )
    ) {
      documentAction(act, id);
      return;
    }
    if (
      [
        "ledger",
        "plan",
        "manage",
        "bulk",
        "academics",
        "logs",
        "reports",
        "reviews",
        "archive",
        "restore",
        "rename",
        "newAcademic",
        "performance",
        "pay",
        "review",
        "life",
      ].includes(act)
    ) {
      await managementAction(act, id);
      return;
    }
    if (act === "close") pendingImport = null;
    if (act === "dataset" && admin) {
      modal.close();
      rangeFrom = rangeTo = "";
      dateDrill = false;
      const next = state.sample ? await api("data") : sampleSchool(state.me);
      useData(next, true);
      page = "Dashboard";
      scope = "";
      filter = "";
      render();
      scrollTo(0, 0);
      return;
    }
    if (
      state?.sample &&
      [
        "mobile",
        "password",
        "add",
        "quick",
        "modify",
        "edit",
        "delete",
        "invite",
      ].includes(act)
    ) {
      toast("Switch back to live data to make changes.");
      return;
    }
    if (act === "institution" && admin && !state.sample) institutionDialog();
    if (act === "clear") {
      scope = "";
      content();
      return;
    }
    if (["notices", "readAll", "readOne"].includes(act))
      return await showNotices(act, id);
    if (["results", "resultImport", "resultTemplate", "addResult", "removeResult"].includes(act))
      return await resultAction(act, id);
    if (act === "notifySettings") return noticeSettings();
    if (act === "compose") return compose();
    if (act === "communications") return communications();
    if (act === "detail") {
      const k = el.dataset.kind,
        student = k === "Students";
      const x = student ? person(+id) : rows(k).find((x) => x.id === +id);
      if (!x) return;
      const fields = student
        ? {}
        : {
            ...(admin ? { Student: audience(x) } : {}),
            Date: date(x.date),
            Total: money(x.total), Paid: money(x.paid), Outstanding: money(x.total - x.paid),
            Details: x.details || "—",
          };
      popup(
        student ? "Student profile" : esc(x.title),
        (student
          ? (admin && !state.sample
              ? btn(
                  "services",
                  "Tracking & downloads",
                  "folder-open",
                  x.id,
                  "quick",
                ) + btn("results", "Examination results", "clipboard-list", x.id, "quick")
              : "") +
            profile(x) +
            (admin && !state.sample
              ? btn("life", "Change status", "user-round-cog", x.id, "quick")
              : "") +
            (!state.sample ? completion(x) + documentsPanel(x) : "") +
            (admin && !state.sample
              ? btn("photo", "Profile picture", "camera", x.id)
              : "")
          : Object.entries(fields)
              .map(
                ([key, v]) =>
                  '<div class="line field"><span>' +
                  key +
                  "</span><b>" +
                  esc(v) +
                  "</b></div>",
              )
              .join("")) +
          (k === "Fees" ? paymentHistory(x) : "") +
          (admin && !state.sample
            ? btn(
                "modify",
                "Edit " + singular[k],
                "pencil",
                k + ":" + id,
                "primary wide",
              )
            : ""),
      );
    }
    if (act === "modify") {
      const [k, n] = id.split(":");
      page = k;
      scope = "";
      filter = "";
      render();
      edit(+n);
    }
    if (act === "login" || act === "forgot") login(act);
    if (act === "nav") {
      modal.close();
      dateDrill = !!(
        admin &&
        page === "Dashboard" &&
        (rangeFrom || rangeTo) &&
        el.closest(".content")
      );
      page = id;
      scope = el.dataset.scope || "";
      filter = "";
      render();
      if (e.detail === 0) $(".tabs .active")?.focus({ preventScroll: true });
      scrollTo(0, 0);
    }
    if (act === "quick") {
      dateDrill = false;
      page = id;
      scope = "";
      filter = "";
      render();
      scrollTo(0, 0);
      edit(0);
    }
    if (act === "add" || act === "edit") edit(+id);
    if (act === "pause") {
      paused = !paused;
      $(".alert div span").style.animationPlayState = paused
        ? "paused"
        : "running";
      el.outerHTML = btn(
        "pause",
        paused ? "Play" : "Pause",
        paused ? "play" : "pause",
        "",
        "tiny",
      );
      draw();
    }
    if (act === "logout") {
      pendingImport = null;
      await api("logout");
      state = null;
      login();
    }
    if (act === "photo" && admin && !state.sample) {
      const user = person(+id) || state.me;
      popup(
        "Profile picture",
        photoPicker(user) +
          '<input type="hidden" name="id" value="' +
          user.id +
          '">',
        "photo",
        "Save picture",
      );
    }
    if (act === "account")
      popup(
        esc(state.me.name),
        avatar(state.me, true) +
          (admin && !state.sample
            ? btn("photo", "Profile picture", "camera", state.me.id)
            : "") +
          "<p>" +
          esc(state.me.phone) +
          "</p>" +
          (admin ? adminTools() : "") +
          (admin ? btn("mobile", "Change mobile number", "phone") : "") +
          (admin && state.backup && !state.sample
            ? btn("backups", "Backups", "database-backup")
            : "") +
          btn("password", "Change password", "key-round") +
          btn("logout", "Sign out", "log-out"),
      );
    if (act === "mobile")
      popup(
        "Change mobile number",
        input("phone", "New mobile number", "tel") +
          input("current", "Current password", "password"),
        "mobile",
      );
    if (act === "password")
      popup(
        "Change password",
        input("current", "Current password", "password") +
          input("password", "New password (10+ characters)", "password"),
        "password",
      );
    if (act === "invite") delivery(await api("invite", { id }));
    const deleteKind = admin ? page : "Students";
    if (act === "delete")
      popup(
        "Delete " + singular[deleteKind] + "?",
        (deleteKind === "Students" ? "<p><b>" + esc(person(+id)?.name || "") + "</b></p>" : "") +
        "<p>This permanently removes the record." +
          (deleteKind === "Students"
            ? " Education records and documents will be deleted. Payment history and activity logs are retained."
            : "") +
          '</p><input type="hidden" name="id" value="' +
          id +
          '"><input type="hidden" name="kind" value="' +
          deleteKind +
          '">',
        "delete",
        "Delete",
      );
  } catch (err) {
    toast(err.message);
  }
};
document.onsubmit = async (e) => {
  e.preventDefault();
  const form = e.target,
    a = form.dataset.action || form.getAttribute("id"),
    data = Object.fromEntries(new FormData(form));
  if (a === "reset") data.token = reset;
  const button = form.querySelector(".primary");
  button.disabled = true;
  try {
    if (a === "permissions") {
      const enabled = data.level.split(",");
      data.settings = Object.fromEntries(Object.keys(state.permissions[data.role]).map(key => [key, enabled.includes(key)]));
      delete data.level;
    }
    if ("targetCollege" in data) resolvePlacement(data);
    if (a === "document" || a === "issue")
      data.file = await readDocument(
        form.querySelector("#documentFile").files[0],
      );
    if (a === "collect") await preparePayment(form, data);
    if (a === "announce") data.files = await readAttachments(form.querySelector("#announcementFiles").files);
    if (form.photo !== undefined) data.photo = form.photo;
    if (a === "photo" && form.photo === undefined)
      throw Error("Choose a picture first.");
    if (a === "previewImport" || a === "previewResults") {
      const file = form.querySelector("#bulkFile").files[0];
      if (file.size > 2097152) throw Error("Choose a file under 2 MB.");
      data.format = file.name.split(".").pop().toLowerCase();
      data.file = await readDocument(file);
    }
    const res = await api(a, a === "register" ? pendingImport : a === "importResults" ? pendingResults : data);
    modal.close();
    if (a === "previewImport" || a === "register")
      return await importResponse(a, data, res);
    if (a === "previewResults" || a === "importResults")
      return await resultResponse(a, data, res);
    if (a === "saveResult" || a === "deleteResult") {
      await refresh();
      await showResults(data.student);
      return;
    }
    if (a === "institution") {
      useData(await api("data"), true);
      render();
      toast("College saved.");
      return;
    }
    if (a === "forgot") {
      login();
      toast(
        res.enabled
          ? "If registered, check your inbox."
          : "Ask your administrator for a new access link.",
      );
      return;
    }
    if (a === "password" || a === "reset") {
      state = null;
      login();
      toast("Password saved. Sign in again.");
      return;
    }
    if (a === "login") {
      universityFilter = collegeFilter = "";
      page = "Dashboard";
      scope = "";
      filter = "";
    }
    if (a === "save" && data.kind === "Students") {
      scope = filter = universityFilter = collegeFilter = "";
    }
    await refresh();
    delivery(res);
    if (a === "permissions") toast("Permissions saved.");
    if (a === "backup") toast("Encrypted backup saved");
    if (a === "purgeCard") toast("Document removed");
    if (a === "announce") {
      if (page !== "Announcements") communications();
      toast("Published to " + res.recipients + " students");
    }
    if (a === "preferences") toast("Notification settings saved");
    if (["issue", "withdraw", "track"].includes(a))
      serviceAction("services", data.student);
    if (["respond", "enquire"].includes(a)) inbox();
    if (a === "academic") academics();
    if (a === "review") reviews();
    if (a === "collect") paymentSaved(res.receipt);
    if (a === "payment")
      popup(
        "Payment recorded",
        receiptLink(state.payments.find((x) => x.id === res.receipt)),
      );
    if (a === "plan") toast("Instalments created");
    if (a === "lifecycle") toast("Changes saved");
    if (["document", "removeDocument", "personal"].includes(a))
      toast("Profile updated");
  } catch (err) {
    toast(err.message);
  } finally {
    button.disabled = false;
  }
};
if (reset) {
  login("reset");
  finishIntro();
} else refresh().catch(() => login()).finally(finishIntro);
setInterval(() => {
  if (state && !admin && !modal.open && !document.hidden && !$("input:focus"))
    api("data")
      .then((next) => {
        if (
          state &&
          !admin &&
          !modal.open &&
          JSON.stringify(state) !== JSON.stringify(next)
        ) {
          state = next;
          render();
        }
      })
      .catch(() => {});
}, 30000);
