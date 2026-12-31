import { createServer, preview } from "vite";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { strict as assert } from "node:assert";
import { writeFileSync, readFileSync, mkdirSync } from "node:fs";

assert.equal(process.env.GCLOUD_PROJECT, "demo-kitapsore-ci");
mkdirSync("test-results", { recursive: true });
const host = "127.0.0.1";
const endpoint =
  "http://127.0.0.1:9299/identitytoolkit.googleapis.com/v1/accounts:";
const email = "restart@example.com",
  password = "Local-restart-fixture-24";
async function account(action) {
  const r = await fetch(endpoint + action + "?key=demo-not-a-real-key", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  assert.equal(r.status, 200);
  return (await r.json()).localId;
}
async function counter() {
  const r = await fetch(
    "http://127.0.0.1:8280/v1/projects/demo-kitapsore-ci/databases/(default)/documents/system/profiles",
    { headers: { authorization: "Bearer owner" } },
  );
  assert.equal(r.status, 200);
  return (await r.json()).fields.last.integerValue;
}
const state = ".private/restart-check.json";
if (process.argv.includes("resume")) {
  const actual = {
    uid: await account("signInWithPassword"),
    last: await counter(),
  };
  assert.ok(actual.uid && actual.last);
  assert.deepEqual(actual, JSON.parse(readFileSync(state, "utf8")));
  console.log("PASS same Auth UID and Firestore counter after restart");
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
      "browser",
      "layout",
      "import-shelf",
      "auth",
      "offline",
    ]) {
      const child = spawn(process.execPath, ["tests/" + test + ".mjs"], {
        env: { ...process.env, KS_INTEGRATION: "1" },
        stdio: "inherit",
      });
      const [code] = await once(child, "exit");
      assert.equal(code, 0, test + " failed");
    }
    writeFileSync(
      state,
      JSON.stringify({ uid: await account("signUp"), last: await counter() }),
    );
  } finally {
    await web.close();
    await prod.close();
  }
}
