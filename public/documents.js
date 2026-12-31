function studentDocuments(x) {
  return (state.documents || []).filter((d) => d.student === x.id);
}
function completion(x, compact = false) {
  const docs = studentDocuments(x);
  const items = {
    Name: x.name,
    "Mobile number": x.phone,
    College: x.collegeId,
    "Admission number": x.admissionNumber,
    Course: x.course,
    Batch: x.batch,
    "Group of study": x.studyGroup,
    "Date of birth": x.dob,
    Address: x.address,
    "Past certificate": docs.some((d) => d.kind === "certificate"),
    "Masked Aadhaar": docs.some((d) => d.kind === "aadhaar"),
  };
  const missing = Object.keys(items).filter((k) => !items[k]);
  const total = Object.keys(items).length,
    percent = Math.round(((total - missing.length) * 100) / total);
  const head =
    '<div class="line"><h3>Profile completion</h3><strong>' +
    percent +
    '%</strong></div><progress aria-label="Profile completion" max="100" value="' +
    percent +
    '"></progress>';
  const coordinator = missing.filter(
    (k) =>
      !((admin || state.permissions.editPersonal) && ["Date of birth", "Address"].includes(k)) &&
      !((admin || state.permissions.manageDocuments) && ["Past certificate", "Masked Aadhaar"].includes(k)),
  );
  const todo = missing.filter((k) => !coordinator.includes(k));
  return (
    '<article class="completion">' +
    head +
    "<p>" +
    (total - missing.length) +
    " of " +
    total +
    " items complete</p>" +
    (compact
      ? btn(
          "nav",
          missing.length ? "Complete profile" : "View profile",
          "arrow-right",
          "Profile",
          "link",
        )
      : (todo.length
          ? "<p><b>" +
            (admin ? "Student to add" : "You can add") +
            "</b> · " +
            todo.join(", ") +
            "</p>"
          : "") +
        (coordinator.length
          ? "<p><b>Coordinator to add</b> · " + coordinator.join(", ") + "</p>"
          : "") +
        (admin || !state.permissions.editPersonal
          ? ""
          : btn(
              "personal",
              "Edit birth date and address",
              "pencil",
              "",
              "link",
            ))) +
    "</article>"
  );
}
function documentsPanel(x) {
  const docs = studentDocuments(x);
  const group = (kind, label) => {
    const files = docs.filter((d) => d.kind === kind);
    return (
      '<section><div class="line"><b>' +
      label +
      "</b>" +
      pill(
        files.length ? files.length + " uploaded" : "Missing",
        files.length > 0,
      ) +
      "</div>" +
      files
        .map(
          (d) =>
            '<div class="doc-file"><strong>' +
            esc(d.label) +
            "</strong><p>" +
            new Date(d.updated).toLocaleDateString("en-IN") +
            " · " +
            d.mime.split("/")[1].toUpperCase() +
            "</p>" +
            pill(d.review, d.review === "Approved") +
            (d.feedback ? "<p>" + esc(d.feedback) + "</p>" : "") +
            '<div class="doc-actions">' +
            (d.mime === "application/pdf"
              ? '<a href="/document/' + d.id + '" download>Download PDF</a>'
              : btn("viewDoc", "View", "eye", d.id, "link")) +
            (admin
              ? btn("review", "Review", "clipboard-check", d.id, "link") +
                (d.kind === "aadhaar"
                  ? btn(
                      "purgeCard",
                      "Remove unsafe copy",
                      "trash-2",
                      d.id,
                      "link",
                    )
                  : "")
              : !state.permissions.manageDocuments ? "" : btn("replaceDoc", "Replace", "refresh-cw", d.id, "link") +
                btn("deleteDoc", "Remove", "trash-2", d.id, "link")) +
            "</div></div>",
        )
        .join("") +
      (!admin && state.permissions.manageDocuments && (kind === "certificate" || !files.length)
        ? btn(
            "uploadDoc",
            kind === "aadhaar" ? "Upload masked Aadhaar" : "Add certificate",
            "upload",
            kind,
            "quick",
          )
        : "") +
      "</section>"
    );
  };
  return (
    '<article class="student-docs"><h3>Admission documents</h3><p>Completion counts uploads. The coordinator reviews each document separately.</p>' +
    group("certificate", "Past certificates") +
    group("aadhaar", "Masked Aadhaar") +
    "</article>"
  );
}
function documentAction(act, id) {
  if (act === "personal" && !admin) {
    popup(
      "Personal details",
      input("dob", "Date of birth", "date", state.me.dob) +
        input("address", "Address", "text", state.me.address),
      "personal",
    );
    return;
  }
  const d = (state.documents || []).find((item) => item.id === Number(id));
  if (act === "viewDoc" && d) {
    popup(
      esc(d.label),
      '<img class="doc-preview" src="/document/' +
        d.id +
        '" alt="Uploaded document">',
    );
    return;
  }
  if (admin) return;
  if (act === "deleteDoc" && d) {
    popup(
      "Remove document?",
      '<input type="hidden" name="id" value="' +
        d.id +
        '"><p>' +
        esc(d.label) +
        " will be removed from your profile.</p>",
      "removeDocument",
      "Remove",
    );
  }
  if (act === "uploadDoc" || act === "replaceDoc") {
    const kind = d?.kind || id,
      card = kind === "aadhaar";
    popup(
      card ? "Masked Aadhaar" : "Past certificate",
      '<input type="hidden" name="id" value="' +
        (d?.id || 0) +
        '"><input type="hidden" name="kind" value="' +
        kind +
        '">' +
        (card
          ? "<p>Use a masked Aadhaar showing only the last four digits. Your coordinator can access it to verify your identity. You can remove it here. Encrypted backup copies remain until rotation.</p>"
          : input(
              "label",
              "Certificate title",
              "text",
              d?.label || "",
              false,
              "e.g. Class 10 marksheet",
            )) +
        filePicker(
          "documentFile",
          "application/pdf,image/jpeg,image/png",
          "PDF, JPEG or PNG · Up to 5 MB",
        ) +
        (card
          ? '<label class="confirm-mask"><input name="masked" type="checkbox" required value="yes">I confirm the first eight digits are hidden.</label>'
          : "") +
        "<p>Your admissions coordinator can view this file. Uploading a previous certificate does not change your current course status.</p>",
      "document",
      d ? "Replace document" : "Upload",
    );
  }
}
async function readDocument(file) {
  if (!file || file.size > 5 * 1024 * 1024)
    throw Error("Choose a file up to 5 MB.");
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(",")[1]);
    reader.onerror = () => reject(Error("Unable to read the file."));
    reader.readAsDataURL(file);
  });
}
