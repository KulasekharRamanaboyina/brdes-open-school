function serviceLinks() {
  return (
    '<div class="toolstrip">' +
    btn("tracking", "Application & admission", "clipboard-list") +
    btn("downloads", "Downloads", "download") +
    btn("ledger", "Receipts", "receipt") +
    btn("support", "Support", "messages-square") +
    "</div>"
  );
}
const serviceDate = (t) =>
  new Date(t).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
function trackingInfo(s) {
  const t = state.progress.find((x) => x.student === s.id);
  const issued = state.issued.some(
    (f) => f.student === s.id && f.kind === "Certificate",
  );
  return (
    [
      ["Application", t?.application || "Awaiting update"],
      ["Admission", t?.admission || "Awaiting update"],
      [
        "Certificate",
        s.certificate
          ? "Received " + date(s.certificate)
          : t?.certification || "Pending",
      ],
    ]
      .map(
        ([k, v]) =>
          '<div class="line field"><span>' +
          k +
          "</span><b>" +
          esc(v) +
          "</b></div>",
      )
      .join("") +
    (issued ? "<p>Certificate PDF available in Downloads.</p>" : "") +
    (t
      ? "<p>" +
        esc(t.note) +
        "</p><p>Updated " +
        serviceDate(t.updated) +
        "</p>"
      : "")
  );
}
function fileList(s, kind) {
  return state.issued
    .filter((f) => f.student === s.id && (!kind || kind === f.kind))
    .map(
      (f) =>
        '<div class="history-item"><strong>' +
        esc(f.label) +
        "</strong><p>" +
        esc(f.kind) +
        " · " +
        serviceDate(f.updated) +
        '</p><a class="file-link" download href="/files/issued/' +
        f.id +
        '">Download PDF</a>' +
        (admin ? btn("withdrawFile", "Withdraw", "trash-2", f.id) : "") +
        "</div>",
    )
    .join("");
}
function downloads() {
  const semesters = new Map(
    rows("Results")
      .filter((r) => r.student === state.me.id)
      .map((r) => [r.semester || "Semester unassigned", r.id]),
  );
  const sheets = [...semesters]
    .map(
      ([term, id]) =>
        '<a class="file-link" download href="/files/semester/' +
        id +
        '">' +
        esc(term) +
        " · PDF</a>",
    )
    .join(" ");
  popup(
    "Downloads",
    btn("ledger", "Payment receipts", "receipt", "", "quick") +
      ["Hall ticket", "Marksheet", "Certificate"]
        .map(
          (kind) =>
            "<h4>" +
            kind +
            "s</h4>" +
            (fileList(state.me, kind) ||
              "<p>No college PDF published yet.</p>") +
            (kind === "Marksheet" && sheets
              ? "<p>Unofficial · Published results only</p>" + sheets
              : ""),
        )
        .join(""),
  );
}
function inbox() {
  const items = state.enquiries
    .filter((x) => person(x.student))
    .sort((a, b) => Number(!!a.reply) - Number(!!b.reply));
  popup(
    admin ? "Student enquiries" : "Student support",
    (admin
      ? ""
      : btn("ask", "New enquiry", "message-circle-plus", "", "primary wide")) +
      (items
        .map(
          (x) =>
            '<div class="history-item"><strong>#' +
            x.id +
            " · " +
            esc(x.subject) +
            "</strong><p>" +
            (admin
              ? esc(person(x.student).name) + " #" + x.student + " · "
              : "") +
            serviceDate(x.created) +
            "</p><p>" +
            esc(x.message) +
            "</p>" +
            (x.reply
              ? "<b>Answered · " +
                serviceDate(x.resolved) +
                "</b><p>" +
                esc(x.reply) +
                "</p>"
              : admin
                ? btn("answer", "Reply", "send", x.id, "quick")
                : "<b>Awaiting reply</b>") +
            "</div>",
        )
        .join("") || "<p>No enquiries yet.</p>"),
  );
}
function serviceAction(act, id) {
  const s = person(+id);
  const message = (key, label) =>
    "<label>" +
    label +
    '<textarea name="' +
    key +
    '" required maxlength="500" rows="4"></textarea></label>';
  switch (act) {
    case "tracking":
      return popup(
        "Application & admission",
        trackingInfo(state.me) +
          btn("downloads", "Downloads", "download", "", "quick"),
      );
    case "downloads":
      return downloads();
    case "support":
      return inbox();
    case "ask":
      return popup(
        "New enquiry",
        input("subject", "Subject").replace(
          'maxlength="500"',
          'maxlength="100"',
        ) + message("message", "How can we help?"),
        "enquire",
        "Send enquiry",
      );
    case "answer": {
      const x = state.enquiries.find((x) => x.id === +id);
      return popup(
        "Reply to " + esc(person(x.student).name),
        hidden("student", x.student) +
          hidden("id", id) +
          "<b>" +
          esc(x.subject) +
          "</b><p>" +
          esc(x.message) +
          "</p>" +
          message("reply", "Response"),
        "respond",
        "Send and resolve",
      );
    }
    case "services":
      return popup(
        esc(s.name) + " · Services",
        trackingInfo(s) +
          btn("setTrack", "Update tracking", "clipboard-list", id, "quick") +
          btn("publishFile", "Publish PDF", "upload", id, "primary wide") +
          fileList(s),
      );
    case "setTrack": {
      const t = state.progress.find((x) => x.student === s.id) || {};
      return popup(
        "Tracking · " + esc(s.name),
        hidden("student", id) +
          dropdown(
            "application",
            "Application",
            [
              "Submitted",
              "Under review",
              "Approved",
              "Changes required",
              "Rejected",
            ],
            t.application,
          ) +
          dropdown(
            "admission",
            "Admission",
            ["Pending", "Processing", "Confirmed", "Waitlisted", "Declined"],
            t.admission,
          ) +
          dropdown(
            "certification",
            "Certificate dispatch",
            ["Pending", "Processing", "Ready", "Dispatched"],
            t.certification,
          ) +
          input("note", "Update for student", "text", t.note || "", true) +
          "<p>Confirm certificate receipt separately in Edit student.</p>",
        "track",
      );
    }
    case "publishFile":
      return popup(
        "Publish to " + esc(s.name),
        hidden("student", id) +
          dropdown(
            "kind",
            "Document",
            ["Hall ticket", "Marksheet", "Certificate"],
            "Hall ticket",
          ) +
          input("label", "Title including semester or exam").replace(
            'maxlength="500"',
            'maxlength="100"',
          ) +
          filePicker(
            "documentFile",
            "application/pdf",
            "College PDF · Up to 5 MB",
          ) +
          (s.expired
            ? "<p>This account has expired. The student cannot sign in.</p>"
            : ""),
        "issue",
        "Publish PDF",
      );
    case "withdrawFile": {
      const f = state.issued.find((x) => x.id === +id);
      return popup(
        "Withdraw PDF?",
        hidden("student", f.student) +
          hidden("id", id) +
          "<p>Remove " +
          esc(f.label) +
          " from this account? Previously downloaded copies will remain.</p>",
        "withdraw",
        "Withdraw",
      );
    }
  }
}
