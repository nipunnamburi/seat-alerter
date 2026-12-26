import { createRequire } from "node:module";
import { spawn } from "node:child_process";
const require = createRequire(import.meta.url);
require("@next/env").loadEnvConfig(process.cwd());
const port = process.env.PORT || "4000";
const secret = process.env.CRON_SECRET;
const monitoring = process.env.SEAT_WATCH_MONITOR_ENABLED === "true";
if (monitoring && !secret) throw new Error("Set CRON_SECRET before enabling the monitoring loop.");
const server = spawn(process.execPath, [require.resolve("next/dist/bin/next"), "start", "backend/seat-watch-app", "-H", "0.0.0.0", "-p", port], {
  stdio: "inherit", env: process.env,
});
let active = false;
const interval = Math.max(45000, Number(process.env.SEAT_WATCH_POLL_MS) || 120000);
const timer = monitoring ? setInterval(async () => {
  if (active) return;
  active = true;
  try {
    const response = await fetch(`http://127.0.0.1:${port}/api/cron/poll-seat-watch`, {
      method: "POST",
      headers: { authorization: `Bearer ${secret}` },
      signal: AbortSignal.timeout(10 * 60 * 1000),
    });
    console.log("[monitor]", response.status, await response.text());
  } catch (error) {
    console.error("[monitor]", error.message);
  } finally {
    active = false;
  }
}, interval) : null;
for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, () => {
  if (timer) clearInterval(timer);
  server.kill(signal);
});
server.on("exit", code => {
  if (timer) clearInterval(timer);
  process.exitCode = code || 0;
});
