import { resolve } from "node:path";
process.chdir(resolve(import.meta.dirname, ".."));
import { createServer } from "vite";
import { createInterface } from "node:readline";
const server = await createServer({
  mode: "emulator",
  server: { host: "127.0.0.1", port: 5173, strictPort: true },
});
await server.listen();
server.printUrls();
console.log(
  "Local test data only. Press Enter to save the test accounts and stop.",
);
const terminal = createInterface({
  input: process.stdin,
  output: process.stdout,
});
terminal.once("line", () => terminal.close());
terminal.once("close", async () => {
  await server.close();
  // Release inherited Windows stdin so the parent CLI can export the emulators.
  process.stdin.unref?.();
});
