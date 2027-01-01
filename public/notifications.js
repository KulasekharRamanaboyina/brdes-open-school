function bell() {
  const count = state.notices.filter((n) => !n.seen).length;
  return (
    '<button type="button" class="bell" data-act="notices" aria-label="Notifications, ' +
    count +
    ' unread">' +
    icon("bell") +
    (count ? "<b>" + (count > 99 ? "99+" : count) + "</b>" : "") +
    "</button>"
  );
}
function channelInfo() {
  return (
    "<p>SMS · " +
    (state.channels.sms ? "Configured" : "Not configured") +
    "<br>WhatsApp · " +
    (state.channels.whatsapp ? "Configured" : "Not configured") +
    "</p>"
  );
}
function communications() {
  popup("College announcements", announcementPanel());
}
function announcementPage() {
  // Mention SMS and WhatsApp only once they are in use.
  const channel = (key, name) => state.channels[key] ? "<span>" + name + ": On</span>" : "";
  const note = channel("sms", "SMS") + channel("whatsapp", "WhatsApp") +
    state.deliveryStats.map((x) => "<span>" + esc(x.channel) + " " + esc(x.status.toLowerCase()) + ": " + x.n + "</span>").join("");
  return peoplePage("Announcements", state.announcements.filter((x) => !collegeFilter || x.collegeId === +collegeFilter), (n) =>
    personItem(n, {
      name: n.title,
      mark: '<span class="avatar">' + icon("megaphone") + "</span>",
      line: n.college + " · " + serviceDate(n.created),
      info: [n.body],
      badge: pill(n.readers + " of " + n.recipients + " read", n.readers === n.recipients),
      brief: n.college + " · " + serviceDate(n.created),
      files: attachmentList(n.id),
    }), { action: btn("compose", "New announcement", "megaphone", "", "primary") }) +
    (note && '<p class="list-note">' + note + "</p>");
}
function announcementPanel() {
  return (
    btn("compose", "New announcement", "megaphone", "", "primary wide") +
      state.deliveryStats
        .map(
          (x) =>
            "<p>" +
            esc(x.channel) +
            " · " +
            esc(x.status) +
            " · " +
            x.n +
            "</p>",
        )
        .join("") +
      state.announcements
        .filter((x) => !collegeFilter || x.collegeId === +collegeFilter)
        .map(
          (n) =>
            '<div class="history-item"><b>' +
            esc(n.title) +
            "</b><p>" +
            esc(n.college) +
            " · " +
            serviceDate(n.created) +
            "</p><p>" +
            esc(n.body) +
            "</p>" +
            attachmentList(n.id) +
            "<strong>" +
            n.readers +
            " of " +
            n.recipients +
            " read</strong></div>",
        )
        .join("")
  );
}
function attachmentList(announcement) {
  const files = announcement ? state.attachments.filter((f) => f.announcement === announcement) : [];
  return files.length ? '<div class="attachments">' + files.map((f) => {
    const url = "/files/announcement/" + f.id;
    return '<a href="' + url + '" download="' + esc(f.name) + '">' +
      (f.mime === "application/pdf" ? icon("file-text") : '<img loading="lazy" src="' + url + '" alt="">') +
      "<span>" + esc(f.name) + "</span></a>";
  }).join("") + "</div>" : "";
}
async function readAttachments(list) {
  const files = [...list];
  if (files.length > 5) throw Error("Attach up to 5 files.");
  if (files.reduce((sum, f) => sum + f.size, 0) > 5 * 1024 * 1024)
    throw Error("Attachments can total up to 5 MB.");
  return Promise.all(files.map(async (f) => ({ name: f.name, file: await readDocument(f) })));
}
function compose() {
  const colleges = catalogue.colleges.filter((c) => !c.archived && !c.universityArchived);
  if (!colleges.length) return institutionDialog();
  popup(
    "New announcement",
    '<label>Choose institution<select required name="collegeId">' +
      choices([["", "Select institution"], ...colleges.map((c) => [c.id, c.university + " / " + c.college])], collegeFilter) +
      "</select></label>" +
      input("title", "Title").replace('maxlength="500"', 'maxlength="100"') +
      '<label>Message<textarea required name="body" maxlength="500" rows="5"></textarea></label><div class="field-title">Attach files (optional)</div>' +
      filePicker(
        "announcementFiles",
        "application/pdf,image/jpeg,image/png",
        "PDF, JPEG or PNG · Up to 5 files, 5 MB in total",
        true,
      ) +
      '<p>Publishes to eligible students at this institution, including their enabled reminder channels.</p>',
    "announce",
    "Publish announcement",
  );
}
function noticeSettings() {
  const toggles = [
    ["sms", "SMS"],
    ["whatsapp", "WhatsApp"],
  ]
    .map(([key, label]) =>
      state.channels[key]
        ? '<label class="notify-choice"><input type="checkbox" name="' +
          key +
          '" value="yes" ' +
          (state.preferences[key] ? "checked" : "") +
          ">Receive " +
          label +
          " alerts</label>"
        : "",
    )
    .join("");
  const android = navigator.userAgent.includes("BRDES/1.5")
    ? '<h4>Android alerts</h4><p>Stay connected while signed in. A persistent notification appears while alerts are running.</p><a class="file-link" href="/android-alerts/start">Enable push alerts</a><a class="file-link" href="/android-alerts/stop">Stop push alerts</a>'
    : "";
  popup(
    "Notification settings",
    "<p>In-app reminders are always available. Optional messages go to " +
      esc(state.me.phone) +
      ".</p>" +
      channelInfo() +
      android +
      toggles,
    toggles ? "preferences" : "",
    "Save preferences",
  );
}
async function showNotices(act = "notices", id) {
  const current = state;
  const result = await (act === "notices"
    ? api("inbox")
    : api("readNotice", { id: Number(id), all: act === "readAll" }));
  if (current !== state) return;
  Object.assign(state, result);
  render();
  const unread = state.notices.some((n) => !n.seen);
  const history = state.notices
    .map(
      (n) =>
        '<div class="history-item notice' +
        (n.seen ? "" : " unread") +
        '"><b>' +
        esc(n.title) +
        "</b><p>" +
        esc(n.body) +
        "</p>" +
        attachmentList(n.announcement) +
        (n.receipt ? receiptFile(n.receipt) : "") +
        '<div class="line">' +
        serviceDate(n.created) +
        (n.seen
          ? " · Read"
          : btn("readOne", "Mark read", "check", n.id, "link")) +
        "</div></div>",
    )
    .join("");
  const active =
    rows("Fees")
      .filter((x) => x.total > x.paid)
      .map((x) => row("Fees", x, true))
      .join("");
  popup(
    "Notifications",
    btn("notifySettings", "Settings", "settings") +
      (unread
        ? btn("readAll", "Read all", "check-check", state.notices[0].id)
        : "") +
      (history ? "<h4>History</h4>" + history : "") +
      (active ? "<h4>Current reminders</h4>" + active : "") +
      (!active && !history ? "<p>No notifications yet.</p>" : ""),
  );
}
