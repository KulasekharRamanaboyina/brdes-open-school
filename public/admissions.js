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
  popup("Add college", input("university", "University") + input("college", "College"), "institution", "Save college");
}
function placementFields(x = {}) {
  return input("targetUniversity", "University", "text", x.university || "") +
    input("targetCollege", "College", "text", x.college || "") +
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
function dateAudience(x) {
  const target = catalogue.colleges.find((c) => c.id === x.collegeId);
  const current = x.student || (target ? "college" : x.id ? "0" : "");
  return (
    '<label>Visible to<select name="audience" required>' +
    choices([
      ["", "Choose recipients"],
      ["0", "All students"],
      ["college", "One college"],
      ...state.students.map((s) => [s.id, s.name + " #" + s.id]),
    ], current) +
    '</select></label><fieldset id="datePlacement"' +
    (current === "college" ? "" : " hidden disabled") + ">" +
    placementFields(target) + "</fieldset>"
  );
}
document.addEventListener("change", (event) => {
  if (event.target.name !== "audience") return;
  const fields = event.target.form.querySelector("#datePlacement");
  fields.hidden = fields.disabled = event.target.value !== "college";
});
function examUpdates() {
  if (admin) return "";
  const colleges = state.me.collegeId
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
