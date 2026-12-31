import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, mkdtempSync } from "node:fs";
import { join, resolve, delimiter } from "node:path";
import { createServer } from "node:net";
import { once } from "node:events";

const testing = process.argv.includes("--test");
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
  ? [9299, 8280, 9250, 4451, 4551, 5274, 4273]
  : [9099, 8080, 4400, 4500, 5173];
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
if (
  !testing &&
  existsSync(data) &&
  readdirSync(data).length &&
  !existsSync(join(data, "firebase-export-metadata.json"))
)
  throw Error("Incomplete emulator snapshot. Keep a copy before retrying.");
const project = testing ? "demo-kitapsore-ci" : "demo-kitapsore";
async function run(script, save) {
  const args = [
    "node_modules/firebase-tools/lib/bin/firebase.js",
    "emulators:exec",
    "--only",
    "auth,firestore",
    "--project",
    project,
    "--config",
    testing ? "firebase.test.json" : "firebase.json",
  ];
  if (existsSync(join(data, "firebase-export-metadata.json")))
    args.push("--import", data);
  if (save) args.push("--export-on-exit", data);
  args.push(script);
  const cli = spawn(process.execPath, args, { stdio: "inherit", env });
  // The CLI receives console interrupts and needs time to export before exiting.
  const wait = () => {};
  process.on("SIGINT", wait);
  const [code] = await once(cli, "exit");
  process.off("SIGINT", wait);
  if (code !== 0)
    throw Error("Emulator session failed. Check the preceding output.");
  if (save && !existsSync(join(data, "firebase-export-metadata.json")))
    throw Error("Emulator export missing");
}
if (testing) {
  await run("node scripts/integration.mjs", true);
  await run("node scripts/integration.mjs resume", false);
} else await run("node scripts/local-web.mjs", true);
