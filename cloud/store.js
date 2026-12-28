// Durable store for one school per Postgres project. The local SQLite file is a disposable working copy.
const fs = require("node:fs"),
  crypto = require("node:crypto"),
  path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const size = 64 * 1024;
function connect(env = process.env) {
  const url = new URL(env.SUPABASE_DB_URL);
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    (!url.hostname.endsWith(".supabase.com") &&
      !url.hostname.endsWith(".supabase.co")) ||
    url.search
  )
    throw Error("Use a Supabase PostgreSQL URL with no query parameters.");
  const { Pool } = require("pg");
  // Trust Supabase's public root only on the pooler connection.
  const ca = env.SUPABASE_CA?.replace(/\\n/g, "\n") ||
    (url.hostname.endsWith(".pooler.supabase.com")
      ? fs.readFileSync(path.join(__dirname, "prod-ca-2021.crt"), "utf8")
      : undefined);
  const pool = new Pool({
    connectionString: url.toString(),
    ssl: {
      rejectUnauthorized: true,
      ...(ca ? { ca } : {}),
    },
    max: 2,
    connectionTimeoutMillis: 12000,
    idleTimeoutMillis: 20000,
    statement_timeout: 30000,
  });
  pool.on("error", () => console.error("Idle database connection closed."));
  return pool;
}
async function open(pool, secret) {
  if (!/^[a-f0-9]{64}$/i.test(secret || ""))
    throw Error(
      "BRDES_CLOUD_KEY must be 32 random bytes expressed as 64 hex characters.",
    );
  const key = Buffer.from(secret, "hex");
  function seal(data, label) {
    const iv = crypto.randomBytes(12),
      cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
    cipher.setAAD(Buffer.from(label));
    return Buffer.concat([
      iv,
      cipher.update(data),
      cipher.final(),
      cipher.getAuthTag(),
    ]);
  }
  function unseal(raw, label) {
    const b = Buffer.from(raw),
      dec = crypto.createDecipheriv("aes-256-gcm", key, b.subarray(0, 12));
    dec.setAAD(Buffer.from(label));
    dec.setAuthTag(b.subarray(-16));
    return Buffer.concat([dec.update(b.subarray(12, -16)), dec.final()]);
  }
  async function transaction(fn) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(229407381)");
      const result = await fn(client);
      await client.query("COMMIT");
      return result;
    } catch (e) {
      await client.query("ROLLBACK").catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  }
  await transaction(async (c) => {
    for (const sql of [
      "CREATE SCHEMA IF NOT EXISTS brdes_cloud",
      "REVOKE ALL ON SCHEMA brdes_cloud FROM PUBLIC",
      "CREATE TABLE IF NOT EXISTS brdes_cloud.blocks (id text PRIMARY KEY, data bytea NOT NULL)",
      "CREATE TABLE IF NOT EXISTS brdes_cloud.images (stamp bigint PRIMARY KEY, version text NOT NULL, refs text[] NOT NULL, manifest bytea NOT NULL)",
      "REVOKE ALL ON ALL TABLES IN SCHEMA brdes_cloud FROM PUBLIC",
    ])
      await c.query(sql);
  });
  let version = null,
    refs = [],
    history = [];
  function status() {
    return { count: history.length, last: history[0] || null };
  }
  async function updateHistory(c) {
    history = (
      await c.query(
        "SELECT stamp FROM brdes_cloud.images WHERE stamp>0 ORDER BY stamp DESC",
      )
    ).rows.map((r) => Number(r.stamp));
  }
  async function load(dir, stamp = 0) {
    return transaction(async (c) => {
      const row = (
        await c.query("SELECT * FROM brdes_cloud.images WHERE stamp=$1", [
          stamp,
        ])
      ).rows[0];
      if (!row)
        throw Error(
          "No cloud snapshot. Import an encrypted backup before deploying.",
        );
      const manifest = JSON.parse(unseal(row.manifest, row.version).toString());
      if (
        !manifest.refs.length ||
        JSON.stringify(manifest.refs) !== JSON.stringify(row.refs)
      )
        throw Error("Snapshot metadata mismatch");
      const file = path.join(dir, "school.db"),
        fd = fs.openSync(file, "wx", 0o600);
      try {
        for (let i = 0; i < row.refs.length; i += 24) {
          const part = row.refs.slice(i, i + 24);
          const chunks = new Map(
            (
              await c.query(
                "SELECT id,data FROM brdes_cloud.blocks WHERE id=ANY($1::text[])",
                [part],
              )
            ).rows.map((x) => [x.id, x.data]),
          );
          for (const id of part)
            fs.writeFileSync(fd, unseal(chunks.get(id), id));
        }
      } finally {
        fs.closeSync(fd);
      }
      const db = new DatabaseSync(file, { readOnly: true });
      try {
        if (
          db.prepare("PRAGMA quick_check").get().quick_check !== "ok" ||
          db.prepare("PRAGMA foreign_key_check").get()
        )
          throw Error("Invalid school database");
      } finally {
        db.close();
      }
      fs.writeFileSync(
        path.join(dir, "documents.key"),
        Buffer.from(manifest.docKey, "base64"),
        { flag: "wx", mode: 0o600 },
      );
      if (!stamp) {
        version = row.version;
        refs = row.refs;
      }
      await updateHistory(c);
    });
  }
  async function assertCurrent(c = pool) {
    const current =
      (await c.query("SELECT version FROM brdes_cloud.images WHERE stamp=0"))
        .rows[0]?.version || null;
    if (current !== version)
      throw Error("Cloud revision changed. Refusing stale data.");
  }
  async function save(file, docKey, backup = false) {
    if (docKey.length !== 32) throw Error("Invalid document key");
    const next = crypto.randomUUID(),
      ids = [],
      known = new Set(refs);
    await transaction(async (c) => {
      await assertCurrent(c);
      const fd = fs.openSync(file, "r");
      try {
        const buf = Buffer.alloc(size);
        let n,
          batch = [];
        async function flush() {
          if (!batch.length) return;
          await c.query(
            "INSERT INTO brdes_cloud.blocks(id,data) VALUES " +
              batch
                .map((_, i) => "($" + (2 * i + 1) + ",$" + (2 * i + 2) + ")")
                .join(",") +
              " ON CONFLICT DO NOTHING",
            batch.flat(),
          );
          batch = [];
        }
        while ((n = fs.readSync(fd, buf, 0, size, null)) > 0) {
          const data = buf.subarray(0, n);
          const id = crypto
            .createHmac("sha256", key)
            .update(data)
            .digest("hex");
          ids.push(id);
          if (!known.has(id)) {
            known.add(id);
            batch.push([id, seal(data, id)]);
          }
          if (batch.length === 24) await flush();
        }
        await flush();
      } finally {
        fs.closeSync(fd);
      }
      if (!ids.length) throw Error("Empty school database");
      const manifest = seal(
        Buffer.from(
          JSON.stringify({ refs: ids, docKey: docKey.toString("base64") }),
        ),
        next,
      );
      await c.query(
        "INSERT INTO brdes_cloud.images VALUES(0,$1,$2,$3) ON CONFLICT(stamp) DO UPDATE SET version=excluded.version,refs=excluded.refs,manifest=excluded.manifest",
        [next, ids, manifest],
      );
      if (backup) {
        await c.query(
          "INSERT INTO brdes_cloud.images SELECT $1,version,refs,manifest FROM brdes_cloud.images WHERE stamp=0",
          [Date.now()],
        );
        await c.query(
          "DELETE FROM brdes_cloud.images WHERE stamp IN (SELECT stamp FROM brdes_cloud.images WHERE stamp>0 ORDER BY stamp DESC OFFSET 14)",
        );
        await updateHistory(c);
      }
      const knownNow = new Set(ids);
      const unused = refs.filter((id) => !knownNow.has(id));
      if (backup || unused.length) {
        const sql =
          "DELETE FROM brdes_cloud.blocks WHERE " +
          (backup ? "" : "id=ANY($1::text[]) AND ") +
          "id NOT IN (SELECT unnest(refs) FROM brdes_cloud.images)";
        await c.query(sql, backup ? [] : [unused]);
      }
    });
    refs = ids;
    version = next;
  }
  return { load, save, assertCurrent, status };
}
module.exports = { open, connect };
