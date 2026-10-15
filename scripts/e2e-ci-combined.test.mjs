import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { getE2EProjects } from "./e2e-projects.mjs";

const SCRIPT_PATH = fileURLToPath(new URL("./e2e-ci-combined.mjs", import.meta.url));
const DASHBOARD_DIR = fileURLToPath(new URL("../apps/dashboard/", import.meta.url));

test("combined runner merges the cohort shard slices and propagates collection and run failures", () => {
  const temporaryDirectory = mkdtempSync(join(tmpdir(), "reintersect-e2e-runner-test-"));
  const binDirectory = join(temporaryDirectory, "bin");
  const executablePath = join(binDirectory, "playwright");
  const fakePlaywrightPath = join(temporaryDirectory, "fake-playwright.mjs");
  const callsPath = join(temporaryDirectory, "calls.jsonl");
  mkdirSync(binDirectory);
  writeFileSync(executablePath, '#!/bin/sh\nexec node "$E2E_FAKE_PLAYWRIGHT_SCRIPT" "$@"\n', {
    mode: 0o755,
  });
  writeFileSync(
    fakePlaywrightPath,
    `import { appendFileSync, readFileSync } from "node:fs";

const args = process.argv.slice(2);
const testListIndex = args.indexOf("--test-list");
const call = { args };

if (testListIndex !== -1) call.testList = readFileSync(args[testListIndex + 1], "utf8");
appendFileSync(process.env.E2E_CAPTURE, JSON.stringify(call) + "\\n");

if (args.includes("--list")) {
  const isVirtual = args.includes("--project=virtual chromium");
  const tests = [];

  if (testListIndex !== -1) {
    tests.push(...call.testList.split("\\n").filter(Boolean).map((test) => "  " + test));
  } else if (isVirtual) {
    tests.push(
      "  [auth setup] › e2e/setup/auth.setup.ts:5:1 › authenticate as admin",
      "  [virtual chromium] › e2e/authenticated/virtual/park.spec.ts:20:3 › parks a list",
    );
  } else {
    tests.push(
      "  [auth setup] › e2e/setup/auth.setup.ts:5:1 › authenticate as admin",
      "  [chromium] › e2e/posts.spec.ts:12:3 › creates a post",
    );
  }

  process.stdout.write([
    "Listing tests:",
    ...tests,
    "Total: " + tests.length + " tests in 2 files",
    "",
  ].join("\\n"));
  if (isVirtual && process.env.E2E_FAIL_VIRTUAL_LIST === "1") process.exitCode = 9;
} else if (process.env.E2E_FAIL_RUN === "1") {
  process.exitCode = 7;
}
`,
  );

  const invoke = (overrides = {}, arguments_ = []) =>
    spawnSync(process.execPath, [SCRIPT_PATH, ...arguments_], {
      cwd: DASHBOARD_DIR,
      env: {
        ...process.env,
        E2E_CAPTURE: callsPath,
        E2E_FAKE_PLAYWRIGHT_SCRIPT: fakePlaywrightPath,
        PATH: `${binDirectory}${delimiter}${process.env.PATH ?? ""}`,
        PLAYWRIGHT_SHARD_INDEX: "3",
        PLAYWRIGHT_SHARD_TOTAL: "8",
        PR_BASE: "main",
        RUNNER_TEMP: temporaryDirectory,
        ...overrides,
      },
      encoding: "utf8",
    });

  const readCalls = () =>
    readFileSync(callsPath, "utf8")
      .trimEnd()
      .split("\n")
      .map((line) => JSON.parse(line));

  try {
    const success = invoke();
    assert.equal(success.status, 0, success.stderr);
    const calls = readCalls();
    assert.equal(calls.length, 3);
    assert.deepEqual(
      calls
        .slice(0, 2)
        .map(({ args }) => args.filter((argument) => argument.startsWith("--project="))),
      [getE2EProjects("standard", true), getE2EProjects("virtual")].map((projects) =>
        projects.map((project) => `--project=${project}`),
      ),
    );
    assert.ok(calls[0].args.includes("--shard=3/8"));
    assert.ok(calls[1].args.includes("--shard=3/8"));
    assert.deepEqual(calls[2].testList.split("\n").filter(Boolean), [
      "[auth setup] › e2e/setup/auth.setup.ts:5:1 › authenticate as admin",
      "[chromium] › e2e/posts.spec.ts:12:3 › creates a post",
      "[virtual chromium] › e2e/authenticated/virtual/park.spec.ts:20:3 › parks a list",
    ]);
    assert.ok(calls[2].args.includes("--test-list"));
    assert.ok(calls[2].args.includes("--global-timeout=3600000"));
    assert.ok(!calls[2].args.some((argument) => argument.startsWith("--shard=")));
    assert.ok(calls[2].args.includes("--project=firefox"));
    assert.ok(calls[2].args.includes("--project=virtual chromium"));
    assert.equal(
      readdirSync(temporaryDirectory).filter((entry) =>
        entry.startsWith("reintersect-e2e-test-list-"),
      ).length,
      0,
    );

    writeFileSync(callsPath, "");
    const validation = invoke({}, ["--list"]);
    assert.equal(validation.status, 0, validation.stderr);
    assert.match(validation.stdout, /Verified 3 tests: 2 standard, 2 virtual \(3\/8\)/u);
    const validationCalls = readCalls();
    assert.equal(validationCalls.length, 3);
    assert.ok(validationCalls[2].args.includes("--list"));
    assert.ok(validationCalls[2].args.includes("--test-list"));
    assert.equal(validationCalls[2].testList, calls[2].testList);

    writeFileSync(callsPath, "");
    const runFailure = invoke({ E2E_FAIL_RUN: "1" });
    assert.equal(runFailure.status, 7, runFailure.stderr);
    assert.equal(readCalls().length, 3);

    writeFileSync(callsPath, "");
    const collectionFailure = invoke({ E2E_FAIL_VIRTUAL_LIST: "1" });
    assert.equal(collectionFailure.status, 9, collectionFailure.stderr);
    assert.equal(readCalls().length, 2);
  } finally {
    rmSync(temporaryDirectory, { force: true, recursive: true });
  }
});
