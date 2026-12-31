const date = (d) =>
  new Date(d + "T12:00:00Z").toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
function install({ db, one, all, run, check, ops, notices, fileType, sealDocument }) {
  // One payment can clear several fees. Its rows share the first row's id as the receipt number.
  if (!all("PRAGMA table_info(payments)").some((c) => c.name === "receipt"))
    db.exec("ALTER TABLE payments ADD COLUMN receipt INTEGER");
  db.exec(`
CREATE TABLE IF NOT EXISTS payment_proofs(receipt INTEGER PRIMARY KEY REFERENCES payments,mime TEXT NOT NULL,body BLOB NOT NULL);
CREATE INDEX IF NOT EXISTS payment_receipt ON payments(receipt);
`);
  // Admins reach every student, staff their PROs' students, PROs their own.
  const reach =
    "SELECT id FROM users WHERE role='student' AND (? OR managerId=? OR managerId IN (SELECT id FROM users WHERE role='pro' AND managerId=?))";
  const scope = (u) => [Number(u.role === "admin"), u.id, u.id];
  const withProof =
    "EXISTS(SELECT 1 FROM payment_proofs WHERE receipt=coalesce(p.receipt,p.id)) proof";
  // Admins also keep the payments of deleted students.
  const list = (u) =>
    all(
      "SELECT p.*," + withProof + " FROM payments p WHERE ? OR student IN (" + reach + ") ORDER BY id DESC",
      Number(u.role === "admin"), ...scope(u),
    );

  function collect(b, str, u, canCollect) {
    const student = one(
      "SELECT id,name,phone,balance FROM profiles WHERE id=? AND id IN (" + reach + ")",
      Number(b.student), ...scope(u),
    );
    if (!canCollect || !student)
      throw Object.assign(Error("You can record payments only for your own students."), { safe: true });
    const amount = Math.round(Number(b.amount) * 100),
      mode = str("method"),
      online = mode === "Online",
      reference = online ? str("reference").replace(/\s+/g, "").toUpperCase() : "";
    check(
      /^\d+(\.\d{1,2})?$/.test(str("amount")) && amount > 0,
      "Enter a paid amount above zero, with at most two decimals.",
    );
    check(["Cash", "Online"].includes(mode), "Choose Cash or Online.");
    check(str("request"), "Refresh and try again.");
    let proof = null;
    if (online && b.file) {
      const bytes = Buffer.from(String(b.file), "base64");
      check(bytes.length <= 5 * 1024 * 1024, "Payment proof can be up to 5 MB.");
      const mime = fileType(bytes);
      check(mime, "Attach the payment proof as a PDF, JPEG or PNG file.");
      proof = { bytes, mime };
    }
    if (online) {
      check(reference || proof, "Enter the UTR number or attach a payment proof.");
      check(
        !reference || (/^[A-Z0-9/_-]{6,40}$/.test(reference) && /\d/.test(reference)),
        "Check the UTR number. Use 6 to 40 letters and digits.",
      );
    }
    return ops.atomic(() => {
      const used = reference && one(
        "SELECT coalesce(receipt,id) id FROM payments WHERE amount>0 AND method<>'Cash' AND upper(replace(reference,' ',''))=?",
        reference,
      );
      check(!used, "This UTR number is already used on receipt #" + used?.id + ".");
      const fees = all(
        "SELECT id,total-paid due FROM records WHERE student=? AND kind='Fees' AND total>paid ORDER BY date,id",
        student.id,
      );
      const due = fees.reduce((n, f) => n + f.due, 0);
      check(due > 0, "This student has no fees due. Ask Admin to add the fee first.");
      check(amount <= due, "Paid amount is more than the INR " + (due / 100).toFixed(2) + " due.");
      let left = amount, receipt = 0;
      for (const fee of fees) {
        if (!left) break;
        const part = Math.min(left, fee.due);
        const id = ops.payment(fee.id, part, str("paidOn"), mode, reference, receipt ? null : str("request"));
        receipt ||= id;
        run("UPDATE payments SET receipt=? WHERE id=?", receipt, id);
        left -= part;
      }
      if (proof)
        run(
          "INSERT INTO payment_proofs(receipt,mime,body) VALUES(?,?,?)",
          receipt, proof.mime, sealDocument(proof.bytes, receipt, "proof"),
        );
      const value = "INR " + (amount / 100).toFixed(2);
      notices.notify(
        student,
        "receipt/" + receipt,
        "Fee payment received",
        value + " received on " + date(str("paidOn")) + " (" + mode + "). Receipt #" + receipt + " is ready to download.",
        null,
        null,
        receipt,
      );
      ops.log(u.id, "Payment collected", "Receipt #" + receipt + " · Student #" + student.id + " · " + value + " · " + mode);
      return { receipt };
    });
  }
  // Students open their own receipts. Staff and PROs open those of their current students.
  function receipt(u, id, canView) {
    const rows = all(
      "SELECT * FROM payments WHERE coalesce(receipt,id)=(SELECT coalesce(receipt,id) FROM payments WHERE id=?) ORDER BY id",
      id,
    );
    const head = rows[0];
    if (!head?.paidOn || head.amount <= 0) return null;
    const allowed =
      u.role === "student" ? head.student === u.id
        : u.role === "admin" || (canView && one("SELECT 1 FROM (" + reach + ") WHERE id=?", ...scope(u), head.student));
    if (!allowed) return null;
    const sum = (key) => rows.reduce((n, x) => n + x[key], 0);
    return { ...head, rows, amount: sum("amount"), balance: sum("balance"), proof: !!one("SELECT 1 FROM payment_proofs WHERE receipt=?", head.id) };
  }
  function proof(u, id, canView) {
    if (u.role === "student") return null;
    const found = receipt(u, id, canView);
    return found && one("SELECT *,receipt student,'proof' kind FROM payment_proofs WHERE receipt=?", found.id);
  }
  return { collect, list, receipt, proof };
}
module.exports = install;
