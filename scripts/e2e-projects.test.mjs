import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { getE2EProjects } from "./e2e-projects.mjs";
import { combinePlaywrightTestLists, parsePlaywrightTestList } from "./e2e-test-list.mjs";

const SCRIPT_PATH = fileURLToPath(new URL("./e2e-projects.mjs", import.meta.url));
const STANDARD_CI_PROJECTS = [
  "chromium",
  "authenticated chromium",
  "public API",
  "public API browser",
];
const RELEASE_CI_PROJECTS = [
  "chromium",
  "authenticated chromium",
  "public API",
  "public API browser",
  "virtual chromium",
  "firefox",
  "webkit",
  "authenticated firefox",
  "authenticated webkit",
];

test("standard and virtual cohorts partition the current CI projects", () => {
  const standard = getE2EProjects("standard");
  const virtual = getE2EProjects("virtual");

  assert.deepEqual(standard, [
    "chromium",
    "authenticated chromium",
    "public API",
    "public API browser",
  ]);
  assert.deepEqual(virtual, ["virtual chromium"]);
  assert.deepEqual(
    [...standard, ...virtual].toSorted(),
    [...STANDARD_CI_PROJECTS, ...virtual].toSorted(),
  );
  assert.equal(new Set(standard).size, standard.length);
  assert.equal(new Set(virtual).size, virtual.length);
});

test("release keeps standard projects and adds the other browser projects", () => {
  const standard = getE2EProjects("standard");
  const release = getE2EProjects("standard", true);

  assert.deepEqual(release, [
    ...standard,
    "firefox",
    "webkit",
    "authenticated firefox",
    "authenticated webkit",
  ]);
  assert.deepEqual(getE2EProjects("virtual", true), ["virtual chromium"]);
  assert.equal(new Set(release).size, release.length);
  assert.deepEqual(
    [...release, ...getE2EProjects("virtual")].toSorted(),
    RELEASE_CI_PROJECTS.toSorted(),
  );
});

test("CLI prints one project name per line", () => {
  const output = execFileSync(process.execPath, [SCRIPT_PATH, "standard", "--release"], {
    encoding: "utf8",
  });

  assert.deepEqual(output.trimEnd().split("\n"), getE2EProjects("standard", true));
});

test("combined shard test list preserves both cohorts and deduplicates shared setup", () => {
  const standard = [
    "Listing tests:",
    "  [auth setup] › e2e/setup/auth.setup.ts:5:1 › authenticate as admin",
    "  [authenticated chromium] › e2e/authenticated/posts.spec.ts:12:3 › creates a post",
    "Total: 2 tests in 2 files",
  ].join("\n");
  const virtual = [
    "Listing tests:",
    "  [auth setup] › e2e/setup/auth.setup.ts:5:1 › authenticate as admin",
    "  [virtual chromium] › e2e/authenticated/virtual/park.spec.ts:20:3 › parks a list",
    "Total: 2 tests in 2 files",
  ].join("\n");

  assert.equal(
    combinePlaywrightTestLists([standard, virtual]),
    [
      "[auth setup] › e2e/setup/auth.setup.ts:5:1 › authenticate as admin",
      "[authenticated chromium] › e2e/authenticated/posts.spec.ts:12:3 › creates a post",
      "[virtual chromium] › e2e/authenticated/virtual/park.spec.ts:20:3 › parks a list",
      "",
    ].join("\n"),
  );
  assert.throws(
    () => combinePlaywrightTestLists([standard, "Listing tests:\nTotal: 0 tests in 0 files"]),
    /non-empty standard and virtual/u,
  );
  assert.deepEqual(parsePlaywrightTestList(combinePlaywrightTestLists([standard, virtual])), [
    "[auth setup] › e2e/setup/auth.setup.ts:5:1 › authenticate as admin",
    "[authenticated chromium] › e2e/authenticated/posts.spec.ts:12:3 › creates a post",
    "[virtual chromium] › e2e/authenticated/virtual/park.spec.ts:20:3 › parks a list",
  ]);
});

test("dashboard E2E shards run both listed cohorts once and always upload their blob report", () => {
  const workflow = readFileSync(new URL("../.github/workflows/pr.yml", import.meta.url), "utf8");
  const dashboardPackage = JSON.parse(
    readFileSync(new URL("../apps/dashboard/package.json", import.meta.url), "utf8"),
  );
  const combinedRunner = readFileSync(new URL("./e2e-ci-combined.mjs", import.meta.url), "utf8");
  const devStackE2e = readFileSync(
    new URL("../packages/dev-stack/src/e2e.ts", import.meta.url),
    "utf8",
  );
  const start = workflow.indexOf("\n  run-e2e-tests:\n");
  const next = workflow.slice(start + 1).search(/\n {2}[a-z][a-z0-9-]+:\n/u);
  const job = workflow.slice(start + 1, start + 1 + next);
  const runStart = job.indexOf("      - name: Run combined e2e tests 🧪");
  const uploadStart = job.indexOf("\n      - name: Upload blob report 📦", runStart);
  const runStep = job.slice(runStart, uploadStart);
  const uploadStep = job.slice(uploadStart);

  assert.doesNotMatch(workflow, /\n {2}setup-e2e-shards:\n/u);
  assert.match(job, /name: Run e2e tests .*matrix\.shardIndex.*\/8/u);
  assert.match(job, /needs: \[optimize_ci, plan-unit-tests, prepare-dashboard-e2e-build\]/u);
  assert.match(job, /needs\.optimize_ci\.outputs\.skip == 'false'/u);
  assert.match(job, /!github\.event\.pull_request\.draft/u);
  assert.match(job, /github\.actor != 'dependabot\[bot\]'/u);
  assert.match(job, /needs\.plan-unit-tests\.result == 'success'/u);
  assert.match(job, /fromJSON\(needs\.plan-unit-tests\.outputs\.jobs\)\.dashboard/u);
  assert.match(job, /shardIndex: \[1,2,3,4,5,6,7,8\]/u);
  assert.doesNotMatch(job, /setup-e2e-shards|shardTotal|shardIndexes/u);
  assert.match(runStep, /run: pnpm stack e2e/u);
  assert.match(runStep, /STACK_E2E_SCRIPT: e2e:ci:combined/u);
  assert.match(runStep, /STACK_E2E_BUILD_MODE: reuse/u);
  assert.match(runStep, /PLAYWRIGHT_BLOB_OUTPUT_NAME: report-\$\{\{ matrix\.shardIndex \}\}\.zip/u);
  assert.match(runStep, /PLAYWRIGHT_SHARD_INDEX: \$\{\{ matrix\.shardIndex \}\}/u);
  assert.match(runStep, /PLAYWRIGHT_SHARD_TOTAL: '8'/u);
  assert.match(combinedRunner, /getE2EProjects\("standard", environment\.PR_BASE === "main"\)/u);
  assert.match(combinedRunner, /getE2EProjects\("virtual"\)/u);
  assert.match(combinedRunner, /const shard = `--shard=\$\{shardIndex\}\/\$\{shardTotal\}`/u);
  assert.match(combinedRunner, /combinePlaywrightTestLists\(\[standardList, virtualList\]\)/u);
  assert.match(combinedRunner, /"--test-list"/u);
  assert.match(dashboardPackage.scripts["e2e:ci:combined"], /e2e-ci-combined\.mjs/u);
  assert.match(devStackE2e, /"e2e:ci:combined"/u);
  assert.match(uploadStep, /if: \$\{\{ !cancelled\(\) && steps\.e2e\.outcome != 'skipped' \}\}/u);
  assert.match(uploadStep, /path: apps\/dashboard\/blob-report/u);

  const mergeStart = workflow.indexOf("\n  merge-e2e-reports:\n");
  const mergeNext = workflow.slice(mergeStart + 1).search(/\n {2}[a-z][a-z0-9-]+:\n/u);
  const mergeJob = workflow.slice(mergeStart + 1, mergeStart + 1 + mergeNext);
  assert.match(mergeJob, /pattern: blob-report-\*/u);
  assert.match(
    mergeJob,
    /if: \$\{\{ !cancelled\(\) && needs\.optimize_ci\.outputs\.skip == 'false'/u,
  );
  assert.match(mergeJob, /needs: \[optimize_ci, plan-unit-tests, run-e2e-tests\]/u);
  assert.match(mergeJob, /needs\.plan-unit-tests\.result == 'success'/u);
  assert.match(mergeJob, /fromJSON\(needs\.plan-unit-tests\.outputs\.jobs\)\.dashboard/u);
  assert.match(mergeJob, /if: always\(\)/u);
});

test("dashboard shards and performance checks consume the same workflow build artifact", () => {
  const workflow = readFileSync(new URL("../.github/workflows/pr.yml", import.meta.url), "utf8");
  const job = (name) => workflow.split(`\n  ${name}:\n`)[1].split(/\n {2}[a-z][a-z0-9-]+:\n/u)[0];
  const producer = job("prepare-dashboard-e2e-build");
  assert.match(
    producer,
    /outputs\.jobs\)\.dashboard \|\| fromJSON\(needs\.plan-unit-tests\.outputs\.jobs\)\.perf/u,
  );
  assert.match(producer, /STACK_E2E_BUILD_MODE: prepare/u);
  assert.match(producer, /include-hidden-files: true/u);
  assert.match(producer, /overwrite: true/u);
  assert.match(producer, /if-no-files-found: error/u);
  assert.match(producer, /apps\/dashboard\/build/u);
  assert.match(producer, /apps\/dashboard\/\.svelte-kit\/output/u);
  assert.match(producer, /apps\/dashboard\/\.svelte-kit\/e2e-build\.json/u);
  assert.doesNotMatch(producer, /playwright install/u);
  for (const name of ["run-e2e-tests", "run-perf-benches"]) {
    const consumer = job(name);
    assert.match(consumer, /needs: \[optimize_ci, plan-unit-tests, prepare-dashboard-e2e-build\]/u);
    assert.match(consumer, /if: \$\{\{ !cancelled\(\) && needs\.optimize_ci\.outputs\.skip/u);
    const [guard] = consumer.split("    steps:\n")[1].split("      - uses:");
    assert.match(guard, /name: Require dashboard build/u);
    assert.match(guard, /if: \$\{\{ needs\.prepare-dashboard-e2e-build\.result != 'success' \}\}/u);
    assert.match(guard, /exit 1/u);
    assert.match(consumer, /STACK_E2E_BUILD_MODE: reuse/u);
    assert.match(consumer, /uses: actions\/download-artifact@v8/u);
    assert.match(consumer, /path: apps\/dashboard/u);
    assert.match(consumer, /name: dashboard-e2e-build-\$\{\{ github\.run_id \}\}/u);
  }
  assert.match(producer, /name: dashboard-e2e-build-\$\{\{ github\.run_id \}\}/u);
  for (const name of ["run-shared-e2e-tests", "run-pwa-update"]) {
    assert.doesNotMatch(job(name), /STACK_E2E_BUILD_MODE|prepare-dashboard-e2e-build/u);
  }
});
