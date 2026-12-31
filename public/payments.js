// Fee collection by Staff and PRO accounts.
const receiptFile = (id) =>
  '<a class="file-link" download href="/files/receipt/' + id + '">' + icon("download") + "Download receipt · PDF #" + id + "</a>";
const proofLink = (p) =>
  p.proof && state.me.role !== "student"
    ? '<a class="file-link" download href="/files/proof/' + (p.receipt || p.id) + '">' + icon("paperclip") + "Payment proof</a>"
    : "";
const collectButton = (s, cl = "") =>
  canEditResults() && s.balance > 0 ? btn("collect", "Record payment", "wallet", s.id, cl) : "";
const payerLabel = (s) => [s.name, s.admissionNumber || "#" + s.id].join(" · ");
function payerDue(s) {
  return s.balance > 0 ? money(s.balance) + " due" : "No fees due";
}
function collectDialog(id) {
  popup(
    "Record payment",
    hidden("request", Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-")) +
      hidden("student", "") +
      input("payer", "Student ID / Name", "text", "", false, "Search by name, ID or mobile")
        .replace("<input ", '<input autocomplete="off" aria-describedby="payers" ') +
      '<div id="payers" class="payers" aria-live="polite"></div>' +
      input("paidOn", "Payment date", "date", today()) +
      input("amount", "Paid amount (₹)", "number").replace('min="0"', 'min="0.01" inputmode="decimal"') +
      '<label>Payment mode<select name="method" required>' +
      choices([["", "Select mode"], ["Cash", "Cash"], ["Online", "Online"]], "") +
      '</select></label><div id="onlineProof" hidden>' +
      input("reference", "UTR number", "text", "", true, "From the payment app or bank message") +
      '<div class="field-title">Or attach payment proof</div>' +
      filePicker("proofFile", "application/pdf,image/jpeg,image/png", "Screenshot or PDF · Up to 5 MB").replace(" required ", " ") +
      "</div><p>The receipt goes to the student's notifications when you save.</p>",
    "collect",
    "Save",
  );
  if (person(+id)) choosePayer(id);
}
function findPayers() {
  const form = $("#collect"), text = form.payer.value.trim().toLowerCase();
  form.student.value = "";
  const matches = !text ? [] : state.students.filter((s) =>
    [s.name, s.admissionNumber, s.phone, "#" + s.id].some((v) => String(v || "").toLowerCase().includes(text)));
  $("#payers").innerHTML = matches.slice(0, 6).map((s) =>
    '<button type="button" data-act="choosePayer" data-id="' + s.id + '"><b>' + esc(payerLabel(s)) + "</b><span>" +
    esc([s.course, s.phone].filter(Boolean).join(" · ")) + "</span><span>" + payerDue(s) + "</span></button>").join("") +
    (matches.length > 6 ? "<p>" + (matches.length - 6) + " more. Keep typing to narrow the list.</p>" : "") +
    (text && !matches.length ? "<p>No matching student in your list.</p>" : "");
}
function choosePayer(id) {
  const s = person(+id), form = $("#collect");
  form.student.value = s.id;
  form.payer.value = payerLabel(s);
  $("#payers").innerHTML = "<p><b>" + payerDue(s) + "</b>" +
    (s.balance > 0 ? ". The payment clears the oldest fee first." : ". Ask Admin to add the fee before recording a payment.") + "</p>";
  form.amount.max = s.balance / 100;
}
document.addEventListener("change", (e) => {
  if (e.target.matches("#collect [name=method]")) $("#onlineProof").hidden = e.target.value !== "Online";
});
async function preparePayment(form, data) {
  if (!data.student) throw Error("Choose the student from the list.");
  const file = data.method === "Online" && form.querySelector("#proofFile").files[0];
  if (data.method === "Online" && !data.reference.trim() && !file)
    throw Error("Enter the UTR number or attach a payment proof.");
  if (file) data.file = await readDocument(file);
}
function paymentSaved(receipt) {
  const paid = state.payments.filter((p) => p.receipt === receipt);
  popup(
    "Payment saved",
    "<p><b>" + money(paid.reduce((n, p) => n + p.amount, 0)) + "</b> from <b>" + esc(paid[0]?.studentName) + "</b> is recorded.</p>" +
      "<p>Receipt #" + receipt + " was sent to the student's notifications.</p>" + receiptFile(receipt),
  );
}
