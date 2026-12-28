const $ = (s) => document.querySelector(s),
  main = $("main"),
  modal = $("dialog");
{
  const intro = $("#school-intro");
  if (intro) {
    const dismiss = () => intro.remove();
    const style = getComputedStyle(intro);
    if (style.display === "none" || style.visibility === "hidden") dismiss();
    else {
      intro.onanimationend = (event) => {
        if (event.animationName === "intro-out") dismiss();
      };
      intro.onanimationcancel = (event) => {
        if (event.animationName === "intro-out") dismiss();
      };
      intro.onclick = dismiss;
      setTimeout(dismiss, style.getPropertyValue("--desktop-loader") ? 15500 : 1600);
    }
  }
}
const esc = (v) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const icon = (n) => '<i data-lucide="' + n + '"></i>',
  logo = '<span class="seal"><img src="/logo.png" alt="BRDES"></span>';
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
function filePicker(id, accept, hint) {
  return `<label class="file-picker">
 <span class="file-surface">
 <input type="file" id="${id}" required accept="${accept}" aria-label="Choose file" aria-describedby="${id}-hint">
 <span class="choose-file">${icon("upload")}<span>Choose file</span></span>
 <span class="file-info" aria-live="polite">No file selected</span>
 </span>
 <span id="${id}-hint" class="file-hint">${hint}</span></label>`;
}
document.addEventListener("change", (e) => {
  const surface = e.target.closest(".file-surface");
  if (!surface) return;
  const file = e.target.files[0];
  surface.querySelector(".choose-file span").textContent = file
    ? "Change file"
    : "Choose file";
  surface.querySelector(".file-info").textContent = file
    ? file.name +
      " · " +
      (file.size >= 1048576
        ? (file.size / 1048576).toFixed(1) + " MB"
        : Math.ceil(file.size / 1024) + " KB")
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
 </form><footer>${icon("shield-check")} Secure access for students and administrators</footer></section>`;
  draw();
}
// Filled silhouettes use transparent cutouts so they work on either glass tint.
const icons = {
  Dashboard:
    '<rect x="2" y="2" width="9" height="11" rx="2.4"/><rect x="13" y="2" width="9" height="7" rx="2.4"/><rect x="2" y="15" width="9" height="7" rx="2.4"/><rect x="13" y="11" width="9" height="11" rx="2.4"/>',
  Students:
    '<circle cx="9" cy="8" r="4.5"/><path d="M1 19c0-3.4 3.6-5 8-5s8 1.6 8 5v.5c0 1-.8 1.5-1.6 1.5H2.6C1.7 21 1 20.5 1 19.5zM14.7 5.3a4 4 0 1 1-.4 6.6 6.4 6.4 0 0 0 .4-6.6M16 14q7 0 7 5 0 1.5-1.7 1.5h-2.5c.6-3.1-.7-5.1-2.8-6.5"/>',
  Fees: '<path d="M2 7c0-1.6 1-2.8 2.6-3.1L17 1.8q2-.3 2 1.6V5H6a1 1 0 0 0 0 2h13q3 0 3 3v1h-5a4 4 0 0 0 0 8h5q-.3 3-3 3H5q-3 0-3-3zm15 6a2 2 0 1 0 0 4h6v-4zm0 1a1 1 0 1 1 0 2 1 1 0 1 1 0-2"/>',
  Exams:
    '<path d="M2 8V7q0-3 3-3h1V2a1 1 0 0 1 2 0v2h8V2a1 1 0 0 1 2 0v2h1q3 0 3 3v1zm0 2h20v9q0 3-3 3H5q-3 0-3-3zm4 3v2h3v-2zm5 0v2h3v-2zm5 0v2h3v-2zM6 17v2h3v-2zm5 0v2h3v-2z"/>',
  Results:
    '<path d="M1 8.2 11 3.4q1-.5 2 0l10 4.8q1 .6 0 1.3l-10 5q-1 .5-2 0l-10-5q-1-.7 0-1.3M5 13.7l6 3q1 .5 2 0l6-3v3.5c-3.5 4.6-10.5 4.6-14 0zm16-1 2-1V18a1 1 0 1 1-2 0z"/>',
  Dates:
    '<path d="M12 1.5a4 4 0 0 0-3 2C5 4.8 5 8 5 11q0 3-2.5 5.5Q1.4 18.5 4 18.5h16q2.6 0 1.5-2Q19 14 19 11c0-3 0-6.2-4-7.5a4 4 0 0 0-3-2M9 20a3.1 3.1 0 0 0 6 0z"/>',
  Profile:
    '<circle cx="12" cy="7.5" r="5.5"/><path d="M2 20c0-4 5-5.5 10-5.5S22 16 22 20q0 2-2 2H4q-2 0-2-2"/>',
};
function tab(k) {
  const label = labels[k] || k;
  return `<button type="button" data-act="nav" data-id="${k}" class="${page === k ? "active" : ""}" aria-label="${label}"><svg viewBox="0 0 24 24" fill="currentColor" fill-rule="evenodd" aria-hidden="true">${icons[k]}</svg><span>${label}</span></button>`;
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
  Fees: "Fee details",
  Dates: "Important dates",
  Exams: "Exam timetable",
  Profile: "My profile",
};
const btn = (act, label, ic, id = "", cl = "") =>
  `<button type="button" data-act="${act}" data-id="${id}" class="${cl}" aria-label="${label}">${accountIcons[act] ? `<svg viewBox="0 0 24 24" fill="currentColor" fill-rule="evenodd" aria-hidden="true">${accountIcons[act]}</svg>` : icon(ic)}<span>${label}</span></button>`;
const rows = (k) =>
  state.records.filter(
    (x) =>
      x.kind === (k === "Results" ? "Exams" : k) &&
      (k !== "Results" || x.result !== "Pending"),
  );
const person = (id) => state.students.find((s) => s.id === id);
const today = () =>
  new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Kolkata" });
const future = (k) => rows(k).filter((x) => x.date >= today());
const pill = (s, ok) =>
  '<small class="' + (ok ? "ok" : "") + '">' + esc(s) + "</small>";
function setupDock() {
  const tabs = $(".tabs");
  tabs.querySelector(".active").setAttribute("aria-current", "page");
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
  const me = state.me,
    nav = Object.keys(icons).filter((k) =>
      admin ? k !== "Profile" : k !== "Students",
    );
  const alerts = admin
    ? []
    : [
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
        ...state.notices
          .filter((n) => n.announcement && !n.seen)
          .map((n) => n.title + " · " + n.body),
        ...future("Exams")
          .filter((x) => x.result === "Pending")
          .map(
            (x) =>
              x.title +
              " • " +
              date(x.date) +
              " at " +
              x.time +
              " · " +
              countdown(x),
          ),
      ];
  main.className = "app";
  main.innerHTML = `<nav aria-label="School navigation"><div class="brand">${logo}<strong>BRDES<em>Open School</em></strong></div><div class="tabs">${nav.map(tab).join("")}</div>
 <div class="bottom">${btn("password", "Change password", "key-round")}${btn("logout", "Sign out", "log-out")}</div></nav>
 <section class="work"><header><span class="mobile-brand">${logo}</span><h2>${labels[page] || page}</h2>${admin ? "" : bell()}<button type="button" data-act="account" aria-label="My account">${avatar(me)}<span>${admin ? "Admin" : esc(me.name.split(" ")[0])}</span></button></header>
 ${alerts.length ? `<div class="alert">${btn("notices", "View notifications", "megaphone", "", "tiny")}<div><span style="animation-duration:${Math.max(14, alerts.join("").length / 10)}s;animation-play-state:${paused ? "paused" : "running"}">${esc(alerts.join("　　 •　　 "))}</span></div>${btn("pause", paused ? "Play" : "Pause", paused ? "play" : "pause", "", "tiny")}</div>` : ""}
  ${admin && page === "Dashboard" ? `<section class="source ${state.sample ? "sample" : ""}"><strong>${state.sample ? "Sample data · Read only" : "Live admissions"}</strong>${btn("dataset", state.sample ? "Back to live" : "Sample data", state.sample ? "undo-2" : "chart-pie")}</section>` : ""}
 ${page === "Dashboard" ? (admin ? admissionsBar() + toolbar() : serviceLinks()) : ""}<div class="content"></div></section>`;
  content();
  setupDock();
}
function content() {
  const dashboard = admin && page === "Dashboard";
  const transactions = dashboard ? dashboardPayments() : [];
  const me = state.me,
    students = dashboard
      ? state.students.filter((x) => inPeriod(x.admitted))
      : state.students,
    fees = rows("Fees").filter((x) => !dashboard || inPeriod(x.date)),
    exams = rows("Exams").filter((x) => !dashboard || inPeriod(x.date)),
    passed = exams.filter((x) => x.result === "Passed").length;
  const stats = admin
    ? [
        [students.length, "Students"],
        [
          money(transactions.reduce((s, x) => s + x.amount, 0)),
          "Fees collected",
        ],
        [money(fees.reduce((s, x) => s + x.total - x.paid, 0)), "Outstanding"],
        [students.filter((x) => x.expired).length, "Expired accounts"],
      ]
    : [
        [money(me.balance), "Outstanding"],
        [future("Exams").length, "Upcoming exams"],
        [passed + " / " + exams.length, "Exams passed"],
        [me.certificate ? "Received" : "Pending", "Certificate"],
      ];
  const targets = admin
    ? [
        ["Students"],
        ["Fees", "Collected"],
        ["Fees", "Outstanding"],
        ["Students", "Expired"],
      ]
    : [
        ["Fees", "Outstanding"],
        ["Exams", "Upcoming"],
        ["Results", "Passed"],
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
            Exams: "No upcoming exams.",
            Dates: "No upcoming dates.",
            Results: "No published results yet.",
          }[k] +
          "</p>")
    }</article>`;
  $(".content").innerHTML =
    page === "Dashboard"
      ? `
 <div class="hero"><div><h2>${admin ? "Admissions overview" : "Welcome, " + esc(me.name.split(" ")[0]) + "!"}</h2><p>${admin ? periodLabel() : esc(me.course) + " · Student #" + me.id + " / " + date(today())}</p></div><img src="/campus.svg" alt=""></div>
 ${admin ? periodControls() : ""}
 ${!admin ? `${completion(me, true)}<article class="placement"><b>${esc(me.university || "University pending")}</b><p>${esc(me.college || "College pending")}</p></article>` : ""}<div class="stats">${stats.map(([v, l], i) => `<button class="metric" data-act="nav" data-id="${targets[i][0]}" data-scope="${targets[i][1] || ""}">${icon((admin ? ["users", "wallet", "clock", "user-round-check"] : ["wallet", "calendar-days", "graduation-cap", "award"])[i])}<strong>${v}</strong>${l}${icon("arrow-up-right")}</button>`).join("")}</div>
 <div class="grid">${
   admin
     ? metrics(
         students,
         transactions,
         exams.filter((x) => x.result !== "Pending"),
       ) + analytics(students, fees, exams)
     : panel(
         "Fees",
         fees.filter((x) => x.total > x.paid),
       )
 }
 ${panel("Exams", admin ? exams.slice().reverse() : future("Exams"))}${panel(
   "Dates",
   admin
     ? rows("Dates")
         .filter((x) => inPeriod(x.date))
         .reverse()
     : future("Dates"),
 )}${panel(admin ? "Students" : "Results", admin ? students : rows("Results").reverse())}</div>`
      : page === "Profile"
        ? completion(me) +
          "<article><h3>Application & admission</h3>" +
          trackingInfo(me) +
          btn("downloads", "Downloads", "download", "", "quick") +
          "</article>" +
          documentsPanel(me) +
          profile(me)
        : `<div class="line"><input type="search" placeholder="Search records" value="${esc(filter)}">${admin && !state.sample && page !== "Results" ? btn("add", "Add " + singular[page], "plus", "", "primary") : ""}</div>${scope ? btn("clear", esc(scope) + " · Clear filter", "x", "", "chip") : ""}<article id="list"></article>`;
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
  if (page === "Results" && !admin)
    $("#list").insertAdjacentHTML(
      "beforebegin",
      academicGraph(rows("Results").filter((x) => x.student === me.id)),
    );
  if (page === "Fees" && !state.sample)
    $("#list").insertAdjacentHTML("beforebegin", feeTools());
  if (["Exams", "Results"].includes(page))
    $("#list").insertAdjacentHTML(
      "beforebegin",
      examUpdates() +
        (admin
          ? ""
          : btn(
              "downloads",
              page === "Results" ? "Semester marksheets" : "Hall tickets",
              "download",
              "",
              "quick",
            )),
    );
  draw();
}
const empty = "<p>No records to display.</p>",
  singular = { Students: "student", Fees: "fee", Dates: "date", Exams: "exam" };
function profile(x) {
  return (
    "<article>" +
    avatar(x, true) +
    "<h3>" +
    esc(x.name) +
    "</h3>" +
    Object.entries({
      "Student ID": Math.abs(x.id),
      Status: lifeOf(x),
      "Admission date": date(x.admitted),
      Email: x.email,
      Phone: x.phone,
      University: x.university,
      College: x.college,
      "College admission number": x.admissionNumber,
      Batch: x.batch,
      Course: x.course,
      "Group of study": x.studyGroup,
      "Date of birth": date(x.dob),
      Address: x.address,
      "Certificate received": date(x.certificate),
      Balance: money(x.balance),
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
          x.result,
          x.semester,
          x.backlog ? "Backlog" : "",
          page === "Students" ? lifeOf(x) : "",
          x.id,
        ]
          .join(" ")
          .toLowerCase()
          .includes(filter.toLowerCase()),
      )
      .map((x) => row(page, x))
      .join("") || empty;
  draw();
}
function row(k, x, compact = false) {
  const student = k === "Students",
    fee = k === "Fees",
    exam = k === "Exams" || k === "Results";
  const subtitle = student
    ? [
        "#" + Math.abs(x.id),
        x.course,
        x.college || "College unassigned",
        x.university,
        x.phone,
      ]
    : [
        admin ? audience(x) : "",
        state.sample && exam ? person(x.student)?.college : "",
        date(x.date),
        exam ? x.time : "",
        k === "Exams" && x.date >= today() && x.result === "Pending"
          ? countdown(x)
          : "",
        x.semester,
        x.backlog ? "Backlog" : "",
        x.details,
      ];
  const status = student
    ? pill(lifeOf(x), lifeOf(x) === "Active")
    : fee
      ? pill(
          x.total === x.paid ? "Paid" : money(x.total - x.paid) + " due",
          x.total === x.paid,
        )
      : exam
        ? pill(
            x.result +
              (x.result === "Pending" ? "" : " · " + x.marks + "/" + x.maximum),
            x.result === "Passed",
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
  const k = page === "Results" ? "Exams" : page,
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
      field("name", "Full name") +
      field("phone", "Mobile number (login)", "tel") +
      placementFields(x) +
      field("admissionNumber", "College admission number", "text", true) +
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
      "<p>Recording receipt expires access once all exams are passed and fees are clear.</p>";
  else {
    html +=
      (k === "Dates"
        ? dateAudience(x)
        : select("student", "Student", [
            ["", "Select student"],
            ...state.students.map((s) => [
              s.id,
              s.name + " #" + s.id + " · " + (s.college || "Unassigned"),
            ]),
          ])) +
      (k === "Exams"
        ? academicField(
            "semester",
            "Semester",
            "Semester",
            x.semester || "",
            true,
          ) + academicField("title", "Subject", "Subject", x.title || "")
        : field("title", "Title")) +
      field("date", k === "Fees" ? "Due date" : "Date", "date");
    if (k === "Fees")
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
    if (k === "Exams")
      html +=
        field("time", "Time", "time") +
        select(
          "result",
          "Result",
          ["Pending", "Passed", "Failed"].map((v) => [v, v]),
        ) +
        input("maximum", "Maximum marks", "number", x.maximum || 100) +
        field("marks", "Marks scored", "number", true);
    html += field(
      "details",
      k === "Exams" ? "Venue / notes" : "Details",
      "text",
      true,
    );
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
      '<p>Email unavailable. Share this one-time link privately with the student. It expires in 24 hours.</p><input readonly value="' +
        esc(res.link) +
        '">' +
        btn("copy", "Copy link", "copy", "", "primary"),
    );
}
document.oninput = (e) => {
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
        "backlogs",
        "pay",
        "retake",
        "review",
        "life",
      ].includes(act)
    ) {
      await managementAction(act, id);
      return;
    }
    if (act === "close") pendingImport = null;
    if (act === "dataset" && admin) {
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
            ...(k === "Fees"
              ? {
                  Total: money(x.total),
                  Paid: money(x.paid),
                  Outstanding: money(x.total - x.paid),
                }
              : k === "Dates"
                ? {}
                : {
                    Time: x.time,
                    Result: x.result,
                    Marks:
                      x.result === "Pending"
                        ? "Pending"
                        : x.marks + " / " + x.maximum,
                  }),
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
                )
              : "") +
            profile(x) +
            (admin && !state.sample && !x.expired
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
          (k === "Fees"
            ? paymentHistory(x)
            : ["Results", "Exams"].includes(k)
              ? examHistory(x)
              : "") +
          (admin && !state.sample
            ? btn(
                "modify",
                "Edit " + singular[k === "Results" ? "Exams" : k],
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
      if (e.detail === 0) $(".tabs .active").focus({ preventScroll: true });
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
    if (act === "delete")
      popup(
        "Delete " + singular[page === "Results" ? "Exams" : page] + "?",
        "<p>This permanently removes the record." +
          (page === "Students"
            ? " Education records and documents will be deleted. Payment history and activity logs are retained."
            : "") +
          '</p><input type="hidden" name="id" value="' +
          id +
          '"><input type="hidden" name="kind" value="' +
          page +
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
    a = form.getAttribute("id"),
    data = Object.fromEntries(new FormData(form));
  if (a === "reset") data.token = reset;
  const button = form.querySelector(".primary");
  button.disabled = true;
  try {
    if (a === "document" || a === "issue")
      data.file = await readDocument(
        form.querySelector("#documentFile").files[0],
      );
    if (form.photo !== undefined) data.photo = form.photo;
    if (a === "photo" && form.photo === undefined)
      throw Error("Choose a picture first.");
    if (data.audience) {
      if (data.audience.startsWith("college-")) {
        data.collegeId = data.audience.slice(8);
        data.student = "0";
      } else data.student = data.audience;
    }
    if (a === "previewImport") {
      const file = form.querySelector("#bulkFile").files[0];
      if (file.size > 2097152) throw Error("Choose a file under 2 MB.");
      data.format = file.name.split(".").pop().toLowerCase();
      data.file = await readDocument(file);
    }
    const res = await api(a, a === "register" ? pendingImport : data);
    modal.close();
    if (a === "previewImport" || a === "register")
      return await importResponse(a, data, res);
    if (a === "manageCollege") {
      universityFilter = collegeFilter = filter = scope = "";
    }
    if (a === "institution") {
      const data = await api("data");
      collegeFilter = String(res.cid);
      universityFilter = data.colleges.find((c) => c.id === res.cid).university;
      if (data.students.some((s) => !s.collegeId))
        universityFilter = collegeFilter = "";
      useData(data);
      scope = filter = "";
      render();
      toast(
        collegeFilter
          ? "College saved and selected."
          : "College saved. Edit unassigned students to enrol them.",
      );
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
    if (a === "backup") toast("Encrypted backup saved");
    if (a === "purgeCard") toast("Document removed");
    if (a === "announce") {
      communications();
      toast("Published to " + res.recipients + " students");
    }
    if (a === "preferences") toast("Notification settings saved");
    if (["issue", "withdraw", "track"].includes(a))
      serviceAction("services", data.student);
    if (["respond", "enquire"].includes(a)) inbox();
    if (a === "manageCollege") directory();
    if (a === "academic") academics();
    if (a === "review") reviews();
    if (a === "payment")
      popup(
        "Payment recorded",
        receiptLink(state.payments.find((x) => x.id === res.receipt)),
      );
    if (a === "plan") toast("Instalments created");
    if (a === "lifecycle" || a === "retake") toast("Changes saved");
    if (["document", "removeDocument", "personal"].includes(a))
      toast("Profile updated");
  } catch (err) {
    toast(err.message);
  } finally {
    button.disabled = false;
  }
};
function finishIntro() {
  $("#school-intro")?.classList.add("ready");
}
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
