let pendingResults;
const canEditResults = () =>
  admin || (state.permissions.viewStudents && state.permissions.createStudent);
async function showResults(id) {
  const { student, results } = await api("results", { id: Number(id) });
  const groups = new Map();
  for (const x of results) {
    if (!groups.has(x.examination)) groups.set(x.examination, []);
    groups.get(x.examination).push(x);
  }
  popup(
    "Examination results",
    "<p><b>" + esc(student.name) + "</b></p>" +
      (canEditResults() ? btn("addResult", "Add result", "plus", student.id, "quick") : "") +
      ([...groups].map(([name, list]) =>
        "<h4>" + esc(name) + "</h4>" + list.map((x) =>
          '<div class="result-row"><div><b>' + esc(x.subject) + "</b><p>" +
          (x.marks === null ? "Marks not entered" : x.marks + " / " + x.maximum) + "</p></div>" +
          pill(x.result, x.result === "Passed") +
          (canEditResults() ? btn("removeResult", "Remove", "trash-2", x.id + ":" + student.id, "tiny") : "") +
          "</div>").join("")).join("") || "<p>No results entered yet.</p>"),
  );
}
function resultImport() {
  pendingResults = null;
  const colleges = state.colleges.filter((c) => !c.archived && !c.universityArchived);
  if (!colleges.length) return toast("Add an active college first.");
  popup(
    "Import results",
    '<label>Choose institution<select required name="collegeId" id="resultCollege">' +
      choices([["", "Select institution"], ...colleges.map((c) => [c.id, c.university + " / " + c.college])],
        colleges.length === 1 ? colleges[0].id : "") +
      "</select></label>" +
      btn("resultTemplate", "Download template with students", "download", "", "quick") +
      "<p>Use one row per subject. Copy a student's row for each extra subject. Result is Passed, Failed or Absent. Marks are optional. Importing again updates earlier entries.</p>" +
      filePicker("bulkFile", ".xlsx,.csv", "CSV or XLSX · Up to 5,000 rows · 2 MB maximum"),
    "previewResults",
    "Check rows",
  );
}
async function resultResponse(action, data, res) {
  const skipped = res.skipped
    ? "<p>" + res.skipped + " not in your student list will be skipped: " + esc(res.unmatched.join(", ")) + (res.skipped > res.unmatched.length ? "…" : "") + "</p>"
    : "";
  if (res.errors?.length) {
    pendingResults = null;
    return popup(
      "Results need changes",
      "<p>Nothing was imported. Correct the file and try again.</p>" +
        btn("resultImport", "Choose another file", "file-up", "", "quick") +
        res.errors.map((x) => "<p>" + esc(x) + "</p>").join("") + skipped,
    );
  }
  if (action === "previewResults") {
    pendingResults = data;
    return popup(
      "Confirm results",
      "<p>" + res.count + " results for " + res.students + " students are ready to import.</p>" + skipped,
      "importResults",
      "Import " + res.count + " results",
    );
  }
  pendingResults = null;
  await refresh();
  toast(res.count + " results saved for " + res.students + " students.");
}
async function resultAction(act, id) {
  if (state?.sample) return;
  if (act === "results") await showResults(id);
  else if (act === "resultImport") resultImport();
  else if (act === "resultTemplate") {
    const college = $("#resultCollege");
    if (!college.reportValidity()) return;
    const link = document.createElement("a");
    link.href = "/files/results/" + college.value;
    link.download = "";
    link.click();
  } else if (act === "addResult")
    popup(
      "Add result",
      hidden("student", id) +
        input("examination", "Examination", "text", "", false, "e.g. Semester 1") +
        input("subject", "Subject") +
        input("marks", "Marks (optional)", "text", "", true) +
        input("maximum", "Maximum marks (optional)", "text", "", true) +
        dropdown("result", "Result", ["Passed", "Failed", "Absent"], "Passed") +
        "<p>Entering the same examination and subject again replaces the earlier result.</p>",
      "saveResult",
      "Save result",
    );
  else if (act === "removeResult") {
    const [result, student] = id.split(":");
    popup("Remove result?", hidden("id", result) + hidden("student", student) + "<p>This removes the entry. You can add it again later.</p>", "deleteResult", "Remove");
  }
}
