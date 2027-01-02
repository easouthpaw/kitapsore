import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, mkdtempSync } from "node:fs";
import { join, resolve, delimiter } from "node:path";
import { createServer } from "node:net";
import { once } from "node:events";

const testing = process.argv.includes("--test");
if (!existsSync("server/functions/node_modules/firebase-functions/package.json")) {
  throw Error("Install the Auth emulator handler with npm ci --prefix server/functions");
}
const env = { ...process.env, FIREBASE_CLI_DISABLE_UPDATE_CHECK: "true" };
const javaFolder = resolve(".private/java");
if (existsSync(javaFolder) && process.platform === "win32") {
  const jre = readdirSync(javaFolder).find(
    (n) =>
      n.startsWith("jdk-25") && existsSync(join(javaFolder, n, "bin/java.exe")),
  );
  if (jre) env.JAVA_HOME = join(javaFolder, jre);
}
if (env.JAVA_HOME) {
  const pathKey =
    Object.keys(env).find((k) => k.toLowerCase() === "path") || "PATH";
  env[pathKey] = join(env.JAVA_HOME, "bin") + delimiter + env[pathKey];
}
if (
  !env.FIREBASE_EMULATORS_PATH &&
  existsSync(".private/cloud-firestore-emulator-v1.23.0.jar")
)
  env.FIREBASE_EMULATORS_PATH = resolve(".private");
const java = spawnSync(
  env.JAVA_HOME ? join(env.JAVA_HOME, "bin", "java") : "java",
  ["-version"],
  { env, encoding: "utf8" },
);
if (!java.stderr || Number(java.stderr.match(/version "(\d+)/)?.[1] || 0) < 25)
  throw Error(
    "Java 25+ is required. Check JAVA_HOME or use npm run dev for guest mode.",
  );
const ports = testing
  ? [9299, 8280, 9250, 4451, 4551, 5274, 4273, 5301, 9300, 9600]
  : [9099, 8080, 4400, 4500, 9150, 5173, 5001, 9299, 9499];
for (const port of ports) {
  const socket = createServer();
  try {
    socket.listen(port, "127.0.0.1");
    await once(socket, "listening");
  } catch {
    throw Error(
      "Port " +
        port +
        " is busy. Stop the existing local session before restarting. No data was changed.",
    );
  } finally {
    socket.close();
  }
}
mkdirSync(".private", { recursive: true });
const data = testing
  ? mkdtempSync(".private/test-state-")
  : ".private/emulator-state";
mkdirSync(data, { recursive: true });
function complete(dir) {
  return [
    "firebase-export-metadata.json",
    "auth_export/accounts.json",
    "firestore_export/firestore_export.overall_export_metadata",
  ].every((file) => existsSync(join(data, dir, file)));
}
function snapshots() {
  // Firebase may leave a fully written export under its original name on Windows.
  const timestamp = (name) => Number(name.match(/\d{13}/)[0]);
  return readdirSync(data)
    .filter((name) =>
      /^(snapshot-\d{13}|firebase-export-\d{13}[A-Za-z0-9]{6})$/.test(name),
    )
    .sort((a, b) => timestamp(a) - timestamp(b));
}
const project = testing ? "demo-kitapsore-ci" : "demo-kitapsore";
async function run(script, save) {
  const args = [
    resolve("node_modules/firebase-tools/lib/bin/firebase.js"),
    "emulators:exec",
    "--only",
    "auth,firestore,functions",
    "--project",
    project,
    "--config",
    resolve(testing ? "firebase.test.json" : "firebase.json"),
  ];
  const previous = snapshots().at(-1);
  if (previous) {
    if (!complete(previous))
      throw Error("Incomplete emulator snapshot. Keep a copy before retrying.");
    args.push("--import", previous);
  }
  let output = "snapshot-" + Date.now();
  if (save) args.push("--export-on-exit", output);
  const before = new Set(readdirSync(data));
  args.push("node ../../scripts/" + script);
  const cli = spawn(process.execPath, args, {
    stdio: "inherit",
    env,
    cwd: data,
  });
  // The CLI receives console interrupts and needs time to export before exiting.
  const wait = () => {};
  process.on("SIGINT", wait);
  const [code] = await once(cli, "exit");
  process.off("SIGINT", wait);
  if (code !== 0)
    throw Error("Emulator session failed. Check the preceding output.");
  if (save && !complete(output)) {
    // Windows can hold the export directory open until Java exits.
    const pending = readdirSync(data).filter(
      (name) =>
        name.startsWith("firebase-export-") &&
        !before.has(name) &&
        complete(name),
    );
    if (pending.length !== 1)
      throw Error("Emulator export missing. Previous snapshot retained.");
    output = pending[0];
    console.log("Recovered complete emulator export after shutdown.");
  }
  if (save) console.log("Saved", join(data, output));
}
if (testing) {
  await run("integration.mjs", true);
  await run("integration.mjs resume", false);
} else await run("local-web.mjs", true);
