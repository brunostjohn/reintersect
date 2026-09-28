import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { getE2EProjects } from "./e2e-projects.mjs";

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
