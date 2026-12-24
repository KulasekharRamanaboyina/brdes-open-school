const { spawn } = require("node:child_process");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const { once } = require("node:events");
const boot = "private/proxy-test-" + process.pid + ".txt",
  port = 3221;
const child = spawn(process.execPath, ["server.js"], {
  env: {
    ...process.env,
    BOOT: boot,
    PORT: String(port),
    NODE_ENV: "production",
    PUBLIC_URL: "https://portal.example.org",
    HOST: "127.0.0.1",
    ADMIN_PHONE: "9000000000",
    DB: ":memory:",
    SMTP_URL: "",
    NOTIFICATIONS_LIVE: "no",
  },
});
child.stderr.pipe(process.stderr);
async function test() {
  await once(child.stdout, "data");
  const [phone, password] = fs.readFileSync(boot, "utf8").split("\n");
  function login(overrides = {}) {
    return new Promise((resolve, reject) => {
      const req = http.request(
        {
          hostname: "127.0.0.1",
          port,
          path: "/api/login",
          method: "POST",
          headers: {
            host: "portal.example.org",
            "x-forwarded-proto": "https",
            origin: "https://portal.example.org",
            "content-type": "application/json",
            ...overrides,
          },
        },
        (res) => {
          res.resume();
          resolve(res);
        },
      );
      req.on("error", reject);
      req.end(JSON.stringify({ phone, password }));
    });
  }
  assert.equal((await login({ "x-forwarded-proto": "http" })).statusCode, 403);
  assert.equal(
    (await login({ origin: "https://another.example.org" })).statusCode,
    403,
  );
  assert.equal((await login({ host: "another.example.org" })).statusCode, 403);
  const ok = await login();
  assert.equal(ok.statusCode, 200);
  assert.match(
    ok.headers["set-cookie"][0],
    /HttpOnly; Secure; SameSite=Strict/,
  );
  console.log(
    "PASS production proxy, HTTPS requirement, origin, host and secure cookies",
  );
}
test().finally(() => {
  child.kill();
  fs.rmSync(boot, { force: true });
});
