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
function universityNames() {
  return [...new Set(catalogue.colleges.map((c) => c.university))];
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
function admissionsBar() {
  const colleges = catalogue.colleges.filter(
    (c) => !universityFilter || c.university === universityFilter,
  );
  return `<section class="institutions">
 <select aria-label="Filter by university" id="universityFilter">${choices([["", "All universities"], ...universityNames().map((n) => [n, n])], universityFilter)}</select>
 <select aria-label="Filter by college" id="collegeFilter">${choices([["", "All colleges"], ...colleges.map((c) => [c.id, c.college + (universityFilter ? "" : " · " + c.university)])], collegeFilter)}</select>
 ${state.sample ? "" : btn("institution", "Add college", "plus", "", "college-add")}
 </section>`;
}
function institutionDialog() {
  popup(
    "Add college",
    "<p>Select an existing university or enter a new one.</p>" +
      input("university", "University") +
      '<datalist id="universities">' +
      universityNames()
        .map((n) => '<option value="' + esc(n) + '"></option>')
        .join("") +
      "</datalist>" +
      input("college", "College"),
    "institution",
    "Save college",
  );
  modal.querySelector("[name=university]").setAttribute("list", "universities");
  modal.querySelector("[name=university]").value = universityFilter;
}
function placementFields(x) {
  const selected = x.id ? x.collegeId : collegeFilter;
  const colleges = catalogue.colleges
    .filter(
      (c) => c.id === x.collegeId || (!c.archived && !c.universityArchived),
    )
    .sort(
      (a, b) =>
        a.college.localeCompare(b.college, "en-IN", { sensitivity: "base" }) ||
        a.university.localeCompare(b.university),
    );
  const counts = new Map();
  for (const c of colleges) {
    const key = c.college.toLowerCase();
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  const options = colleges.map((c) => [
    c.id,
    counts.get(c.college.toLowerCase()) > 1
      ? c.college + " · " + c.university
      : c.college,
  ]);
  return (
    '<label>College<select name="collegeId" id="placementCollege" required>' +
    choices([["", "Select college"], ...options], selected) +
    '</select></label><label>University<output id="placementUniversity" for="placementCollege" aria-live="polite">' +
    esc(placementUniversityName(selected)) +
    "</output></label>"
  );
}
function placementUniversityName(id) {
  return (
    catalogue.colleges.find((c) => c.id === Number(id))?.university ||
    "Select a college to see its university"
  );
}
function audience(x) {
  if (x.student) return person(x.student)?.name || "Student";
  if (!x.collegeId) return "All students";
  const c = catalogue.colleges.find((c) => c.id === x.collegeId);
  return c.college + " · " + c.university;
}
function dateAudience(x) {
  const current =
    x.student ||
    ((x.id ? x.collegeId : collegeFilter)
      ? "college-" + (x.collegeId || collegeFilter)
      : x.id
        ? "0"
        : "");
  return (
    '<label>Visible to<select name="audience" required>' +
    choices(
      [
        ["", "Choose recipients"],
        ["0", "All students across all colleges"],
        ...catalogue.colleges.map((c) => [
          "college-" + c.id,
          c.college + " · " + c.university,
        ]),
        ...state.students.map((s) => [s.id, s.name + " #" + s.id]),
      ],
      current,
    ) +
    "</select></label>"
  );
}
document.addEventListener("change", (e) => {
  const el = e.target;
  if (el.id === "placementCollege") {
    modal.querySelector("#placementUniversity").textContent =
      placementUniversityName(el.value);
    return;
  }
  if (!["collegeFilter", "universityFilter"].includes(el.id)) return;
  if (el.id === "universityFilter") {
    universityFilter = el.value;
    collegeFilter = "";
  } else {
    collegeFilter = el.value;
    if (collegeFilter)
      universityFilter = catalogue.colleges.find(
        (c) => c.id === +collegeFilter,
      ).university;
  }
  filter = scope = "";
  useData(catalogue);
  render();
});
function examUpdates() {
  const colleges = admin
    ? catalogue.colleges.filter(
        (c) =>
          (!universityFilter || universityFilter === c.university) &&
          (!collegeFilter || +collegeFilter === c.id),
      )
    : state.me.collegeId
      ? [{ ...state.me, id: state.me.collegeId }]
      : [];
  if (!colleges.length)
    return '<article class="updates">Assign a college to preview its exam updates.</article>';
  const results = page === "Results";
  const heading = results ? "Result releases" : "Upcoming timetable";
  const content = colleges
    .map((c) => {
      const local = state.sample
        ? rows(page).filter(
            (x) =>
              person(x.student)?.collegeId === c.id &&
              (results || x.date >= today()),
          )
        : mockCollegeUpdates(c, results);
      const records = state.sample
        ? [...new Map(local.map((x) => [x.title + x.date, x])).values()]
        : local;
      return (
        "<section><h4>" +
        esc(c.college) +
        "</h4><p>" +
        esc(c.university) +
        "</p>" +
        (records
          .map((x) => {
            const info = results
              ? state.sample
                ? "Results published"
                : x.result + " · " + x.marks + " / 100"
              : x.time + " · " + x.details;
            return (
              '<div class="line field"><span>' +
              esc(x.title) +
              "<br>" +
              date(x.date) +
              "</span><b>" +
              esc(info) +
              "</b></div>"
            );
          })
          .join("") || "<p>No updates.</p>") +
        "</section>"
      );
    })
    .join("");
  return (
    '<article class="updates"><details ' +
    (state.sample ? "open" : "") +
    "><summary>" +
    heading +
    " · Mock preview</summary><p>Simulated college updates only. These do not change actual student records.</p>" +
    content +
    "</details></article>"
  );
}
function mockCollegeUpdates(c, results) {
  const offset = c.id % 5;
  const start = Date.parse(today());
  return ["English", "Computer applications", "Environmental studies"].map(
    (title, i) => ({
      title,
      date: new Date(start + ((results ? -32 : 5) + offset + 3 * i) * 86400000)
        .toISOString()
        .slice(0, 10),
      time: (offset + i) % 2 ? "10:00" : "14:00",
      details: "Hall " + (1 + offset + i),
      result: "Passed",
      marks: 55 + ((offset * 7 + i * 11) % 43),
    }),
  );
}
