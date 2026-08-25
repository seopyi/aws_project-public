import { spawn } from "node:child_process";

function run(script) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script], { stdio: "inherit", env: process.env });
    child.once("error", reject);
    child.once("exit", (code) => code === 0 ? resolve() : reject(new Error(`${script} exited with ${code}`)));
  });
}

if ((process.env.RUN_DB_SETUP ?? "true").toLowerCase() !== "false") {
  await run("scripts/db/migrate-postgres.mjs");
  await run("scripts/db/seed-kfood-postgres.mjs");
}

await import("../../server.js");
