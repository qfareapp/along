import { readdir } from "node:fs/promises";
import { spawn } from "node:child_process";
async function findTests(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const rows = await Promise.all(
    entries.map((entry) =>
      entry.isDirectory()
        ? findTests(`${directory}/${entry.name}`)
        : entry.name.endsWith(".test.ts")
          ? [`${directory}/${entry.name}`]
          : [],
    ),
  );
  return rows.flat().sort();
}
// Explicit filenames work identically in Windows and POSIX npm shells.
const files = await findTests("src");
if (!files.length) throw new Error("No API tests discovered.");
const child = spawn(
  process.execPath,
  ["--import", "tsx", "--test", "--test-concurrency=1", ...files],
  {
    stdio: "inherit",
    windowsHide: true,
    env: { ...process.env, NODE_ENV: "test", OPERATIONS_ALERT_URL: undefined },
  },
);
child.on("error", (error) => {
  console.error(error.message);
  process.exitCode = 1;
});
child.on("exit", (code) => {
  process.exitCode = code ?? 1;
});
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => child.kill(signal));
