import assert from "node:assert/strict";
import test from "node:test";
import {
  analyzeCreateReintersectRange,
  checkCreateReintersectPr,
  checkCreateReintersectPush,
  isCreateReintersectInput,
} from "./create-reintersect-release-policy.mjs";

const BASE_SHA = "a".repeat(40);
const HEAD_SHA = "b".repeat(40);
const NULL_SHA = "0".repeat(40);
const MANIFEST_PATH = "packages/create-reintersect/package.json";
const SDK_MANIFEST_PATH = "packages/sdk/package.json";
const TEMPLATE_PATH = "packages/create-reintersect/src/templates/hosted.ts";

const fakeGit =
  ({ base = "0.1.0", head = "0.1.0", baseSdk = "0.4.1", headSdk = "0.4.1", paths = [] }) =>
  ({ command, args }) => {
    assert.equal(command, "git");
    if (args[0] === "diff") return paths.map((changed) => `${changed}\0`).join("");
    if (args[0] === "ls-tree") {
      const missing = args[2] === BASE_SHA && base === null;
      return missing ? "" : `${args.at(-1)}\n`;
    }
    const [sha, path] = args[1].split(":");
    const versions = {
      [`${BASE_SHA}:${MANIFEST_PATH}`]: base,
      [`${HEAD_SHA}:${MANIFEST_PATH}`]: head,
      [`${BASE_SHA}:${SDK_MANIFEST_PATH}`]: baseSdk,
      [`${HEAD_SHA}:${SDK_MANIFEST_PATH}`]: headSdk,
    };
    return JSON.stringify({ version: versions[`${sha}:${path}`] });
  };

const checkPr = (options, registryVersions = ["0.0.1", "0.1.0"]) =>
  checkCreateReintersectPr({
    baseSha: BASE_SHA,
    headSha: HEAD_SHA,
    registryVersions,
    gitRun: fakeGit(options),
  });

test("package sources, templates and the bundled deploy workflow are release inputs", () => {
  assert.equal(isCreateReintersectInput(TEMPLATE_PATH), true);
  assert.equal(isCreateReintersectInput("packages/create-reintersect/README.md"), true);
  assert.equal(isCreateReintersectInput("packages/create-reintersect/buildConstants.ts"), true);
  assert.equal(isCreateReintersectInput("packages/deploy-action/src/workflow.ts"), true);
});

test("tests and unrelated packages are not release inputs", () => {
  assert.equal(isCreateReintersectInput("packages/create-reintersect/src/create.test.ts"), false);
  assert.equal(isCreateReintersectInput("packages/create-reintersect/vitest.config.ts"), false);
  assert.equal(isCreateReintersectInput("packages/deploy-action/src/main.ts"), false);
  assert.equal(isCreateReintersectInput("apps/dashboard/src/app.html"), false);
});

test("a pull request that touches no input and keeps the SDK version passes", () => {
  const analysis = checkPr({ paths: ["apps/dashboard/src/app.html"] });
  assert.equal(analysis.releaseRequired, false);
});

test("a test-only change needs no version bump", () => {
  const analysis = checkPr({ paths: ["packages/create-reintersect/src/create.test.ts"] });
  assert.equal(analysis.releaseRequired, false);
});

test("a template change without a version bump fails and names the inputs", () => {
  assert.throws(
    () => checkPr({ paths: [TEMPLATE_PATH] }),
    /must go above 0\.1\.0 because its inputs changed \(packages\/create-reintersect\/src\/templates\/hosted\.ts\)/u,
  );
});

test("a deploy workflow change without a version bump fails", () => {
  assert.throws(
    () => checkPr({ paths: ["packages/deploy-action/src/workflow.ts"] }),
    /must go above 0\.1\.0/u,
  );
});

test("an SDK version change without a create-reintersect bump fails and names both versions", () => {
  assert.throws(
    () => checkPr({ headSdk: "0.4.2" }),
    /because @reintersect\/sdk moved from 0\.4\.1 to 0\.4\.2/u,
  );
});

test("a bumped version that npm does not have passes", () => {
  const analysis = checkPr({ head: "0.1.1", headSdk: "0.5.0", paths: [TEMPLATE_PATH] });
  assert.equal(analysis.releaseRequired, true);
  assert.equal(analysis.versionIncreased, true);
});

test("a bumped version that npm already has fails", () => {
  assert.throws(
    () => checkPr({ head: "0.1.1", paths: [TEMPLATE_PATH] }, ["0.1.0", "0.1.1"]),
    /create-reintersect@0\.1\.1 already exists on npm/u,
  );
});

test("a lowered version does not count as a bump", () => {
  const analysis = analyzeCreateReintersectRange({
    baseSha: BASE_SHA,
    headSha: HEAD_SHA,
    mode: "pr",
    run: fakeGit({ base: "0.2.0", head: "0.1.9" }),
  });
  assert.equal(analysis.versionIncreased, false);
});

test("a pull request that adds the package counts as a first release", () => {
  const analysis = checkPr({ base: null, paths: [MANIFEST_PATH] }, ["0.0.1"]);
  assert.equal(analysis.releaseRequired, true);
  assert.equal(analysis.versionIncreased, true);
});

test("a push stages create-reintersect only when its version went up", () => {
  const push = (options) =>
    checkCreateReintersectPush({ baseSha: BASE_SHA, headSha: HEAD_SHA, run: fakeGit(options) });
  assert.equal(push({ head: "0.1.1" }).releaseRequired, true);
  assert.equal(push({}).releaseRequired, false);
});

test("a branch-creating push has no baseline and releases nothing", () => {
  const result = checkCreateReintersectPush({
    baseSha: NULL_SHA,
    headSha: HEAD_SHA,
    run: fakeGit({}),
  });
  assert.equal(result.releaseRequired, false);
});
