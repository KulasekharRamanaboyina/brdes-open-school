function countdown(x) {
  const n = (Date.parse(x.date) - Date.parse(today())) / 86400000;
  return n === 0 ? "Today" : n === 1 ? "Tomorrow" : n + " days left";
}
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
  popup(
    "College announcements",
    btn("compose", "New announcement", "megaphone", "", "primary wide") +
      channelInfo() +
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
            "</p><strong>" +
            n.readers +
            " of " +
            n.recipients +
            " read</strong></div>",
        )
        .join(""),
  );
}
function compose() {
  const colleges = state.colleges.filter(
    (c) =>
      !c.archived &&
      !c.universityArchived &&
      (!universityFilter || c.university === universityFilter),
  );
  popup(
    "New announcement",
    '<label>College<select required name="collegeId"><option value="">Choose college</option>' +
      choices(
        colleges.map((c) => [c.id, c.college + " · " + c.university]),
        collegeFilter,
      ) +
      "</select></label>" +
      input("title", "Title").replace('maxlength="500"', 'maxlength="100"') +
      '<label>Message<textarea required name="body" maxlength="500" rows="5"></textarea></label><p>Publishes to eligible students at this college, including their enabled reminder channels.</p>',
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
        '</p><div class="line">' +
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
      .join("") +
    future("Exams")
      .filter((x) => x.result === "Pending")
      .map((x) => row("Exams", x, true))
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
