import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { spawn } from "node:child_process";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const [command = "dev", ...args] = process.argv.slice(2);

// Load the shared root environment before Next initializes its environment
// snapshot for the frontend directory.
require("@next/env").loadEnvConfig(root, command === "dev");
const child = spawn(process.execPath, [
  require.resolve("next/dist/bin/next"), command, "frontend", ...args,
], { cwd: root, env: process.env, stdio: "inherit" });

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => child.kill(signal));
}
child.on("error", error => { console.error(error.message); process.exitCode = 1; });
child.on("exit", code => { process.exitCode = code ?? 1; });
