// biome-ignore-all lint/suspicious/noUndeclaredEnvVars: This CI orchestrator runs outside Turbo.
import { spawnSync } from "node:child_process";
import {
  appendFileSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

const [concurrency, ...packages] = process.argv.slice(2);
if (!(["4", "8"].includes(concurrency) && packages.length)) {
  throw new Error("Expected concurrency 4 or 8 and package paths");
}
const affected = JSON.parse(process.env.PROJECTS);
const selected = packages.filter((path) => affected.includes("*") || affected.includes(path));
if (!selected.length) process.exit(0);

const summaries = ".turbo/runs";
mkdirSync(summaries, { recursive: true });
const previous = new Set(readdirSync(summaries));
const result = spawnSync(
  "pnpm",
  [
    "exec",
    "turbo",
    "run",
    "typecheck:ci",
    ...selected.map((path) => `--filter=./${path}`),
    `--concurrency=${concurrency}`,
    "--continue=dependencies-successful",
    "--summarize",
    "--output-logs=full",
    "--log-order=grouped",
  ],
  { stdio: "inherit" },
);
if (result.error) throw result.error;
if (result.signal) throw new Error(`Typecheck group terminated: ${result.signal}`);

const created = readdirSync(summaries).filter(
  (name) => name.endsWith(".json") && !previous.has(name),
);
if (created.length !== 1) throw new Error("Expected one new Turbo run summary");
const summary = JSON.parse(readFileSync(join(summaries, created[0]), "utf8"));
const tasks = summary.tasks.filter((task) => task.task === "typecheck:ci");
const statuses = selected.map((path) => {
  const task = tasks.find((entry) => entry.directory === path);
  const status = task?.execution?.exitCode ?? 1;
  const directory = join(process.env.RUNNER_TEMP, "typecheck-logs", path);
  mkdirSync(directory, { recursive: true });
  writeFileSync(join(directory, "typecheck-ci.status"), String(status));
  if (task?.logFile && existsSync(task.logFile))
    copyFileSync(task.logFile, join(directory, "typecheck-ci.log"));
  const seconds = task?.execution
    ? (task.execution.endTime - task.execution.startTime) / 1000
    : "—";
  return { path, status, seconds, cache: task?.cache?.status ?? "NOT RUN" };
});
if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    `\n| Package | Exit | Seconds | Cache |\n| --- | ---: | ---: | --- |\n${statuses.map(({ path, status, seconds, cache }) => `| ${path} | ${status} | ${seconds} | ${cache} |`).join("\n")}\n`,
  );
}
process.exit(result.status || (statuses.some(({ status }) => status !== 0) ? 1 : 0));
