import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getE2EProjects } from "./e2e-projects.mjs";
import { combinePlaywrightTestLists, parsePlaywrightTestList } from "./e2e-test-list.mjs";

const runPlaywright = (args, capture = false) => {
  const result = spawnSync(
    "playwright",
    args,
    capture ? { encoding: "utf8" } : { stdio: "inherit" },
  );

  if (result.error) throw result.error;
  if (result.status === 0) return capture ? result.stdout : undefined;

  if (capture) {
    process.stdout.write(result.stdout ?? "");
    process.stderr.write(result.stderr ?? "");
  }

  process.exitCode = result.status ?? 1;
  return undefined;
};

const run = () => {
  const arguments_ = process.argv.slice(2);
  const listOnly = arguments_.includes("--list");

  if (arguments_.some((argument) => argument !== "--list")) {
    throw new Error("Only --list is supported.");
  }

  const environment = process.env;
  const shardIndex = environment.PLAYWRIGHT_SHARD_INDEX;
  const shardTotal = environment.PLAYWRIGHT_SHARD_TOTAL;

  if (!(shardIndex && shardTotal)) {
    throw new Error("PLAYWRIGHT_SHARD_INDEX and PLAYWRIGHT_SHARD_TOTAL are required.");
  }

  const standard = getE2EProjects("standard", environment.PR_BASE === "main");
  const virtual = getE2EProjects("virtual");
  const shard = `--shard=${shardIndex}/${shardTotal}`;
  const list = (projects) =>
    runPlaywright(
      [
        "test",
        "--list",
        "--reporter=list",
        ...projects.map((project) => `--project=${project}`),
        shard,
      ],
      true,
    );
  const standardList = list(standard);
  if (standardList === undefined) return;
  const virtualList = list(virtual);
  if (virtualList === undefined) return;

  const testList = combinePlaywrightTestLists([standardList, virtualList]);
  const testCounts = [standardList, virtualList]
    .map(parsePlaywrightTestList)
    .map((tests) => tests.length);
  const temporaryDirectory = mkdtempSync(
    join(environment.RUNNER_TEMP || tmpdir(), "reintersect-e2e-test-list-"),
  );

  try {
    const testListPath = join(temporaryDirectory, "tests.txt");
    writeFileSync(testListPath, testList);

    if (listOnly) {
      const selectedList = runPlaywright(
        [
          "test",
          "--list",
          "--reporter=list",
          ...[...standard, ...virtual].map((project) => `--project=${project}`),
          "--test-list",
          testListPath,
        ],
        true,
      );
      if (selectedList === undefined) return;

      const expected = parsePlaywrightTestList(testList);
      const selected = parsePlaywrightTestList(selectedList);
      const selectedSet = new Set(selected);
      if (expected.length !== selected.length || expected.some((test) => !selectedSet.has(test))) {
        throw new Error(
          "Combined Playwright test list does not match the standard and virtual shard slices.",
        );
      }

      process.stdout.write(selectedList);
      process.stdout.write(
        `Verified ${selected.length} tests: ${testCounts[0]} standard, ${testCounts[1]} virtual (${shardIndex}/${shardTotal}).\n`,
      );
      return;
    }

    runPlaywright([
      "test",
      ...[...standard, ...virtual].map((project) => `--project=${project}`),
      "--test-list",
      testListPath,
      "--global-timeout=3600000",
    ]);
  } finally {
    rmSync(temporaryDirectory, { force: true, recursive: true });
  }
};

try {
  run();
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
