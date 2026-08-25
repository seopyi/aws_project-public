import { spawn } from "node:child_process";

process.env.DATABASE_URL ??= "postgresql://eatsafe:eatsafe@localhost:54329/eatsafe";
process.env.DATABASE_SSL ??= "disable";

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: "inherit", env: process.env, shell: false });
    child.once("error", reject);
    child.once("exit", (code) => code === 0 ? resolve() : reject(new Error(`${command} exited with ${code}`)));
  });
}

await run(process.execPath, ["scripts/db/migrate-postgres.mjs"]);
await run(process.execPath, ["scripts/db/seed-kfood-postgres.mjs"]);
await run(process.execPath, [
  "--import", "tsx", "--test", "--test-concurrency=1",
  "tests/postgresql-schema.test.ts",
  "tests/kfood-catalog-api.test.ts",
  "tests/reference-translation-api.test.ts",
  "tests/place-report-api.test.ts",
  "tests/seoul-tourism-restaurant-match.test.ts",
]);
