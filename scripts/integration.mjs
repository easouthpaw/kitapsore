import { resolve } from "node:path";
import { createServer, preview } from "vite";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { strict as assert } from "node:assert";
import { writeFileSync, readFileSync, mkdirSync } from "node:fs";

const state = resolve(process.cwd(), "restart-check.json");
process.chdir(resolve(import.meta.dirname, ".."));
assert.equal(process.env.GCLOUD_PROJECT, "demo-kitapsore-ci");
mkdirSync("test-results", { recursive: true });
const host = "127.0.0.1";
const endpoint =
  "http://127.0.0.1:9299/identitytoolkit.googleapis.com/v1/accounts:";
const email = "restart@example.com",
  password = "Local-restart-fixture-24";
async function profile() {
  const r = await fetch(
    endpoint + "signInWithPassword" + "?key=demo-not-a-real-key",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    },
  );
  assert.equal(r.status, 200);
  const { localId: uid, idToken } = await r.json();
  async function read(path) {
    const response = await fetch(
      "http://127.0.0.1:8280/v1/projects/demo-kitapsore-ci/databases/(default)/documents/" +
        path,
      { headers: { authorization: "Bearer " + idToken } },
    );
    assert.equal(response.status, 200);
    return (await response.json()).fields;
  }
  const number = (await read("profiles/" + uid)).number.integerValue;
  const last = (await read("system/profiles")).last.integerValue;
  assert.ok(uid && number && last);
  return { uid, number, last };
}

if (process.argv.includes("resume")) {
  const actual = await profile();
  assert.deepEqual(actual, JSON.parse(readFileSync(state, "utf8")));
  console.log(
    "PASS same Auth UID, profile number and Firestore counter after restart",
  );
} else {
  const web = await createServer({
    mode: "integration",
    server: { host, port: 5274, strictPort: true },
    cacheDir: "node_modules/.vite-integration",
  });
  await web.listen();
  const prod = await preview({
    preview: { host, port: 4273, strictPort: true },
  });
  try {
    for (const test of [
      "security",
      "migration",
      "migration-worker",
      "migration-session",
      "migration-cutover",
      "migration-books",
      "migration-import",
      "migration-owner",
      "migration-tabs",
      "storage-mode",
      "migration-scale",
      "migration-latency",
      "migration-recovery",
      "browser",
      "layout",
      "import-shelf",
      "shelf-navigation",
      "shelf-filters",
      "shelf-authors",
      "passport",
      "reading-progress",
      "history",
      "edition-search",
      "photo-crop",
      "isbn-camera",
      "backup-roundtrip",
      "auth",
      "account-session",
      "offline",
    ]) {
      const child = spawn(process.execPath, ["tests/" + test + ".mjs"], {
        env: {
          ...process.env,
          KS_INTEGRATION: "1",
          KS_EMAIL: email,
          KS_PASSWORD: password,
        },
        stdio: "inherit",
      });
      const [code] = await once(child, "exit");
      assert.equal(code, 0, test + " failed");
    }
    writeFileSync(state, JSON.stringify(await profile()));
  } finally {
    await web.close();
    await prod.close();
  }
}
