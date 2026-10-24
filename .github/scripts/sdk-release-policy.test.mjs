import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { runCommand } from "./sdk-release-command.mjs";
import {
  analyzeGitRange,
  changedRelevantCatalogKeys,
  checkPrPolicy,
  checkPushPolicy,
  classifyReleasePath,
  compareStableVersions,
  createPushOutputs,
  createStagingVersion,
  evaluateRegistryPublish,
  gitDiffSpec,
  parseRegistryState,
  parseStableVersion,
  qualifyChangedPaths,
  readRegistryState,
  rewriteGeneratedManifest,
} from "./sdk-release-policy.mjs";

const BASE_SHA = "a".repeat(40);
const HEAD_SHA = "b".repeat(40);
const PACKAGE_NAME = "@reintersect/sdk";
const WORKSPACE_MANIFEST = `
packages:
  - packages/*

catalog:
  emoji-regex: 10.6.0
  vitest: 4.1.0

catalogs:
  effect:
    '@effect/platform': 0.94.5
    effect: 3.19.18
  react-native:
    react-native: 0.83.2
`;

const LEGACY_WORKSPACE_MANIFEST = `
packages:
  - packages/*

catalog:
  '@effect/platform': 0.94.5
  effect: 3.19.18
  emoji-regex: 10.6.0
  vitest: 4.1.0
`;

const sourceManifest = (version) => `${JSON.stringify({ name: PACKAGE_NAME, version })}\n`;

const makeGitRun = ({
  baseVersion = "0.1.0",
  headVersion = "0.1.1",
  paths = ["packages/sdk/package.json"],
  baseWorkspace = WORKSPACE_MANIFEST,
  headWorkspace = WORKSPACE_MANIFEST,
} = {}) => {
  const calls = [];
  const shownFiles = new Map([
    [`${BASE_SHA}:packages/sdk/package.json`, sourceManifest(baseVersion)],
    [`${HEAD_SHA}:packages/sdk/package.json`, sourceManifest(headVersion)],
    [`${BASE_SHA}:pnpm-workspace.yaml`, baseWorkspace],
    [`${HEAD_SHA}:pnpm-workspace.yaml`, headWorkspace],
  ]);
  const run = ({ command, args }) => {
    calls.push({ args, command });
    assert.equal(command, "git");
    if (args[0] === "cat-file") return "";
    if (args[0] === "diff") return paths.length === 0 ? "" : `${paths.join("\0")}\0`;
    const shownFile = args[0] === "show" ? shownFiles.get(args[1]) : undefined;
    if (shownFile !== undefined) return shownFile;
    throw new Error(`Unexpected fake command: ${args.join(" ")}`);
  };
  return { calls, run };
};

test("stable SemVer parsing and comparison reject non-stable and non-increasing values", () => {
  assert.deepEqual(parseStableVersion("12.34.56"), [12n, 34n, 56n]);
  assert.equal(compareStableVersions("0.1.1", "0.1.0"), 1);
  assert.equal(compareStableVersions("2.0.0", "2.0.0"), 0);
  assert.equal(compareStableVersions("1.9.9", "2.0.0"), -1);
  for (const version of ["v1.2.3", "01.2.3", "1.2", "1.2.3-beta.1", "1.2.3+build"]) {
    assert.throws(() => parseStableVersion(version), /stable X\.Y\.Z SemVer/u);
  }
});

test("path classification includes only SDK artifact inputs", () => {
  const qualifyingPaths = [
    "packages/sdk/src/client.ts",
    "packages/api/src/api.ts",
    "packages/jsx/src/ast.ts",
    "packages/sdk/package.json",
    "packages/api/package.json",
    "packages/jsx/package.json",
    "packages/sdk/scripts/finalizeBuild.mjs",
    "packages/sdk/scripts/verifyDocumentation.mjs",
    "packages/sdk/scripts/futurePackageStep.mjs",
    ".github/scripts/sdk-release-command.mjs",
    ".github/scripts/sdk-release-policy.mjs",
    "packages/sdk/tsdown.config.ts",
    "packages/sdk/README.md",
    "tsconfig.json",
    "config/typescript-config/base.json",
    "config/typescript-config/future.json",
  ];
  for (const path of qualifyingPaths) {
    assert.notEqual(classifyReleasePath({ path }), null, `${path} should qualify`);
  }

  const excludedPaths = [
    "packages/sdk/src/client.test.ts",
    "packages/api/src/schemas/dtos.spec.ts",
    "packages/jsx/src/types.typecheck.tsx",
    "packages/sdk/vitest.config.ts",
    "packages/sdk/scripts/verifyTsconfig.mjs",
    ".github/scripts/sdk-release-policy.test.mjs",
    "packages/api/README.md",
    "docs/packages/sdk.mdx",
    "apps/dashboard/src/lib/sdk.ts",
    "packages/sdk-playground/src/index.ts",
    "pnpm-lock.yaml",
    "package.json",
  ];
  for (const path of excludedPaths) {
    assert.equal(classifyReleasePath({ path }), null, `${path} should not qualify`);
  }

  assert.equal(classifyReleasePath({ path: "pnpm-workspace.yaml" }), null);
  assert.equal(
    classifyReleasePath({ path: "pnpm-workspace.yaml", changedCatalogKeys: ["effect"] }),
    "catalog:effect",
  );
});

test("catalog classification is content-aware for bundled runtime dependencies", () => {
  const unrelatedChange = WORKSPACE_MANIFEST.replace("vitest: 4.1.0", "vitest: 4.2.0");
  const relevantChange = unrelatedChange.replace("effect: 3.19.18", "effect: 3.20.0");
  assert.deepEqual(changedRelevantCatalogKeys(WORKSPACE_MANIFEST, unrelatedChange), []);
  assert.deepEqual(changedRelevantCatalogKeys(WORKSPACE_MANIFEST, relevantChange), ["effect"]);
  assert.throws(
    () =>
      changedRelevantCatalogKeys(
        WORKSPACE_MANIFEST,
        relevantChange.replace("  emoji-regex: 10.6.0\n", ""),
      ),
    /must declare catalog key emoji-regex exactly once/u,
  );
  assert.throws(
    () => changedRelevantCatalogKeys(WORKSPACE_MANIFEST, "packages:\n  - packages/*\n"),
    /has no top-level catalog/u,
  );
  assert.deepEqual(
    qualifyChangedPaths({ paths: ["pnpm-workspace.yaml"], changedCatalogKeys: [] }),
    [],
  );
});

test("catalog keys resolve from either the default or the effect catalog", () => {
  assert.deepEqual(changedRelevantCatalogKeys(LEGACY_WORKSPACE_MANIFEST, WORKSPACE_MANIFEST), []);
  assert.deepEqual(
    changedRelevantCatalogKeys(
      LEGACY_WORKSPACE_MANIFEST,
      WORKSPACE_MANIFEST.replace("effect: 3.19.18", "effect: 3.22.1"),
    ),
    ["effect"],
  );
  assert.throws(
    () =>
      changedRelevantCatalogKeys(
        LEGACY_WORKSPACE_MANIFEST,
        WORKSPACE_MANIFEST.replace("  vitest: 4.1.0", "  effect: 3.19.18"),
      ),
    /must declare catalog key effect exactly once/u,
  );
});

test("Git analysis uses three-dot PR and two-dot push diffs", () => {
  const pr = makeGitRun();
  const prAnalysis = analyzeGitRange({
    baseSha: BASE_SHA,
    headSha: HEAD_SHA,
    mode: "pr",
    run: pr.run,
  });
  assert.equal(prAnalysis.releaseRequired, true);
  assert.equal(
    pr.calls.find(({ args }) => args[0] === "diff")?.args[4],
    `${BASE_SHA}...${HEAD_SHA}`,
  );
  assert.equal(pr.calls.find(({ args }) => args[0] === "diff")?.args[1], "--no-renames");

  const push = makeGitRun();
  analyzeGitRange({ baseSha: BASE_SHA, headSha: HEAD_SHA, mode: "push", run: push.run });
  assert.equal(
    push.calls.find(({ args }) => args[0] === "diff")?.args[4],
    `${BASE_SHA}..${HEAD_SHA}`,
  );
  assert.equal(
    gitDiffSpec({ baseSha: BASE_SHA, headSha: HEAD_SHA, mode: "pr" }),
    `${BASE_SHA}...${HEAD_SHA}`,
  );
});

test("created release branches are validated no-op pushes without a Git range", () => {
  const run = () => {
    throw new Error("Git must not run for a created ref.");
  };
  assert.deepEqual(
    checkPushPolicy({
      baseSha: "0".repeat(40),
      branch: "dev",
      headSha: HEAD_SHA,
      run,
    }),
    {
      base_version: "",
      npm_tag: "staging",
      release_required: false,
      source_version: "",
      target_version: "",
    },
  );
  assert.equal(
    checkPushPolicy({
      baseSha: "0".repeat(64),
      branch: "main",
      headSha: HEAD_SHA,
      run,
    }).release_required,
    false,
  );
  assert.throws(
    () =>
      checkPushPolicy({
        baseSha: "0".repeat(39),
        branch: "dev",
        headSha: HEAD_SHA,
        run,
      }),
    /base SHA must be a non-zero full Git commit SHA/u,
  );
  assert.throws(
    () =>
      checkPushPolicy({
        baseSha: "0".repeat(40),
        branch: "dev",
        headSha: "0".repeat(40),
        run,
      }),
    /head SHA must be a non-zero full Git commit SHA/u,
  );
  assert.throws(
    () => gitDiffSpec({ baseSha: "0".repeat(40), headSha: HEAD_SHA, mode: "pr" }),
    /base SHA must be a non-zero full Git commit SHA/u,
  );
});

test("shared command execution returns stdout and redacts subprocess failures", () => {
  assert.equal(
    runCommand({
      args: ["-e", 'process.stdout.write("release-output")'],
      command: process.execPath,
      cwd: process.cwd(),
    }),
    "release-output",
  );
  assert.throws(
    () =>
      runCommand({
        args: ["-e", 'process.stderr.write("private detail"); process.exit(2)'],
        command: process.execPath,
        cwd: process.cwd(),
      }),
    (error) => {
      assert.equal(error.message, `${process.execPath} -e failed.`);
      assert.equal(error.message.includes("private detail"), false);
      return true;
    },
  );
});

test("version-only increases release and excluded-only changes no-op", () => {
  const versionOnly = analyzeGitRange({
    baseSha: BASE_SHA,
    headSha: HEAD_SHA,
    mode: "push",
    run: makeGitRun().run,
  });
  assert.equal(versionOnly.releaseRequired, true);
  assert.deepEqual(versionOnly.qualifyingChanges, [
    { path: "packages/sdk/package.json", reason: "package-manifest" },
  ]);

  const excludedOnly = analyzeGitRange({
    baseSha: BASE_SHA,
    headSha: HEAD_SHA,
    mode: "push",
    run: makeGitRun({
      baseVersion: "0.1.0",
      headVersion: "0.1.0",
      paths: ["packages/sdk/src/client.test.ts", "pnpm-lock.yaml"],
    }).run,
  });
  assert.equal(excludedOnly.releaseRequired, false);
});

test("qualifying changes fail closed on equal, decreasing, and malformed versions", () => {
  for (const [baseVersion, headVersion] of [
    ["0.1.0", "0.1.0"],
    ["0.2.0", "0.1.9"],
  ]) {
    assert.throws(
      () =>
        analyzeGitRange({
          baseSha: BASE_SHA,
          headSha: HEAD_SHA,
          mode: "pr",
          run: makeGitRun({ baseVersion, headVersion, paths: ["packages/sdk/src/client.ts"] }).run,
        }),
      /is not greater/u,
    );
  }
  assert.throws(
    () =>
      analyzeGitRange({
        baseSha: BASE_SHA,
        headSha: HEAD_SHA,
        mode: "pr",
        run: makeGitRun({ headVersion: "0.1.1-next.1" }).run,
      }),
    /stable X\.Y\.Z/u,
  );
  assert.throws(
    () => gitDiffSpec({ baseSha: "missing", headSha: HEAD_SHA, mode: "pr" }),
    /full Git commit SHA/u,
  );
});

test("PR policy rejects stable versions already present on npm", () => {
  const registryState = parseRegistryState({
    versionsJson: '["0.1.0","0.1.1"]',
    distTagsJson: '{"latest":"0.1.0"}',
  });
  assert.throws(
    () =>
      checkPrPolicy({
        baseSha: BASE_SHA,
        headSha: HEAD_SHA,
        gitRun: makeGitRun().run,
        registryVersions: registryState.versions,
      }),
    /already exists on npm/u,
  );
  assert.equal(
    checkPrPolicy({
      baseSha: BASE_SHA,
      headSha: HEAD_SHA,
      gitRun: makeGitRun().run,
      registryVersions: ["0.1.0"],
    }).headVersion,
    "0.1.1",
  );
});

test("push target and registry preflight are idempotent and reject stale staging", () => {
  const target = createStagingVersion("0.2.0", HEAD_SHA);
  assert.equal(target, "0.2.0-staging.bbbbbbbbbbbb");
  assert.throws(
    () => createStagingVersion("0.2.0", `012345678901${"a".repeat(28)}`),
    /numeric SemVer identifier with a leading zero/u,
  );
  const analysis = { baseVersion: "0.1.0", headVersion: "0.2.0", releaseRequired: true };
  assert.equal(createPushOutputs({ analysis, branch: "main", headSha: HEAD_SHA }).npm_tag, "");
  assert.equal(
    createPushOutputs({ analysis, branch: "dev", headSha: HEAD_SHA }).npm_tag,
    "staging",
  );

  const existing = parseRegistryState({
    versionsJson: `["0.1.0","${target}"]`,
    distTagsJson: `{"latest":"0.1.0","staging":"${target}"}`,
  });
  assert.deepEqual(
    evaluateRegistryPublish({ branch: "dev", registryState: existing, targetVersion: target }),
    {
      reason: "version-exists",
      shouldPublish: false,
    },
  );

  const older = parseRegistryState({
    versionsJson: '["0.1.0","0.1.1-staging.aaaaaaaaaaaa"]',
    distTagsJson: '{"latest":"0.1.0","staging":"0.1.1-staging.aaaaaaaaaaaa"}',
  });
  assert.equal(
    evaluateRegistryPublish({ branch: "dev", registryState: older, targetVersion: target })
      .shouldPublish,
    true,
  );

  for (const staging of ["0.2.0-staging.aaaaaaaaaaaa", "0.3.0-staging.aaaaaaaaaaaa"]) {
    const stale = parseRegistryState({
      versionsJson: '["0.1.0"]',
      distTagsJson: `{"latest":"0.1.0","staging":"${staging}"}`,
    });
    assert.throws(
      () => evaluateRegistryPublish({ branch: "dev", registryState: stale, targetVersion: target }),
      /stale or colliding/u,
    );
  }

  assert.deepEqual(
    evaluateRegistryPublish({ branch: "main", registryState: older, targetVersion: "0.2.0" }),
    { reason: "version-absent", shouldPublish: true },
  );
  assert.deepEqual(
    evaluateRegistryPublish({ branch: "main", registryState: existing, targetVersion: "0.1.0" }),
    { reason: "version-exists", shouldPublish: false },
  );
  assert.throws(
    () =>
      evaluateRegistryPublish({
        branch: "dev",
        registryState: older,
        targetVersion: "0.2.0-staging.012345678901",
      }),
    /numeric commit identifier with a leading zero/u,
  );
});

test("main registry preflight requires a version above every published stable", () => {
  const diverged = parseRegistryState({
    versionsJson: '["0.1.0","0.2.0","0.3.0+build.1","9.0.0-staging.aaaaaaaaaaaa"]',
    distTagsJson: "{}",
  });
  assert.throws(
    () =>
      evaluateRegistryPublish({ branch: "main", registryState: diverged, targetVersion: "0.2.1" }),
    /not greater than published stable 0\.3\.0/u,
  );
  assert.throws(
    () =>
      evaluateRegistryPublish({ branch: "main", registryState: diverged, targetVersion: "0.3.0" }),
    /not greater than published stable 0\.3\.0/u,
  );
  assert.deepEqual(
    evaluateRegistryPublish({ branch: "main", registryState: diverged, targetVersion: "0.2.0" }),
    { reason: "version-exists", shouldPublish: false },
  );
  assert.deepEqual(
    evaluateRegistryPublish({ branch: "main", registryState: diverged, targetVersion: "0.3.1" }),
    { reason: "version-absent", shouldPublish: true },
  );

  const prereleaseOnly = parseRegistryState({
    versionsJson: '["9.0.0-staging.aaaaaaaaaaaa"]',
    distTagsJson: '{"staging":"9.0.0-staging.aaaaaaaaaaaa"}',
  });
  assert.deepEqual(
    evaluateRegistryPublish({
      branch: "main",
      registryState: prereleaseOnly,
      targetVersion: "0.1.0",
    }),
    { reason: "version-absent", shouldPublish: true },
  );
});

test("registry responses fail closed when malformed", () => {
  assert.throws(
    () => parseRegistryState({ versionsJson: "not-json", distTagsJson: "{}" }),
    /not valid JSON/u,
  );
  assert.throws(
    () => parseRegistryState({ versionsJson: "[]", distTagsJson: "{}" }),
    /empty versions list/u,
  );
  assert.throws(
    () => parseRegistryState({ versionsJson: '["0.1.0"]', distTagsJson: "[]" }),
    /JSON object/u,
  );
  assert.throws(
    () =>
      evaluateRegistryPublish({
        branch: "dev",
        registryState: parseRegistryState({
          versionsJson: '["0.1.0"]',
          distTagsJson: '{"staging":"broken"}',
        }),
        targetVersion: "0.2.0-staging.bbbbbbbbbbbb",
      }),
    /valid npm SemVer/u,
  );
});

test("npm lookups are deferred for unrelated PRs and injectable for preflight", () => {
  const unrelated = makeGitRun({
    baseVersion: "0.1.0",
    headVersion: "0.1.0",
    paths: ["docs/packages/sdk.mdx"],
  });
  const npmMustNotRun = () => {
    throw new Error("npm should not run");
  };
  assert.equal(
    checkPrPolicy({
      baseSha: BASE_SHA,
      headSha: HEAD_SHA,
      gitRun: unrelated.run,
      npmRun: npmMustNotRun,
    }).releaseRequired,
    false,
  );

  const npmCalls = [];
  assert.equal(
    checkPrPolicy({
      baseSha: BASE_SHA,
      headSha: HEAD_SHA,
      gitRun: makeGitRun().run,
      npmRun: ({ args, command }) => {
        npmCalls.push({ args, command });
        return '["0.1.0"]';
      },
    }).releaseRequired,
    true,
  );
  assert.equal(npmCalls.length, 1);
  const [npmCall] = npmCalls;
  assert.equal(npmCall.args[2], "versions");
  assert.throws(
    () =>
      checkPrPolicy({
        baseSha: BASE_SHA,
        headSha: HEAD_SHA,
        gitRun: makeGitRun().run,
        npmRun: () => {
          throw new Error("npm registry unavailable");
        },
      }),
    /npm registry unavailable/u,
  );

  const calls = [];
  const registryState = readRegistryState({
    run: ({ args, command }) => {
      calls.push({ args, command });
      return args[2] === "versions"
        ? '["0.1.0","0.1.1-staging.aaaaaaaaaaaa"]'
        : '{"latest":"0.1.0","staging":"0.1.1-staging.aaaaaaaaaaaa"}';
    },
  });
  assert.equal(calls.length, 2);
  assert.deepEqual(registryState.versions, ["0.1.0", "0.1.1-staging.aaaaaaaaaaaa"]);
});

test("main pushes release a newer stable version npm lacks even when the range leaves the SDK alone", () => {
  const unchangedRange = () =>
    makeGitRun({
      baseVersion: "0.1.1",
      headVersion: "0.1.1",
      paths: ["docs/packages/sdk.mdx"],
    }).run;
  const npmVersions =
    (versions) =>
    ({ args, command }) => {
      assert.equal(command, "npm");
      assert.equal(args[2], "versions");
      return JSON.stringify(versions);
    };
  const npmMustNotRun = () => {
    throw new Error("npm should not run");
  };
  const push = ({ branch, npmRun, run = unchangedRange() }) =>
    checkPushPolicy({ baseSha: BASE_SHA, headSha: HEAD_SHA, branch, run, npmRun });

  assert.deepEqual(
    push({ branch: "main", npmRun: npmVersions(["0.1.0", "0.1.1-staging.aaaaaaaaaaaa"]) }),
    {
      base_version: "0.1.1",
      npm_tag: "",
      release_required: true,
      source_version: "0.1.1",
      target_version: "0.1.1",
    },
  );
  assert.equal(
    push({ branch: "main", npmRun: npmVersions(["0.1.0", "0.1.1"]) }).release_required,
    false,
  );
  assert.equal(
    push({ branch: "main", npmRun: npmVersions(["0.1.0", "0.2.0"]) }).release_required,
    false,
  );
  assert.equal(push({ branch: "dev", npmRun: npmMustNotRun }).release_required, false);
  assert.equal(
    push({ branch: "main", npmRun: npmMustNotRun, run: makeGitRun().run }).release_required,
    true,
  );
});

test("generated manifest verification rewrites only its version", async (context) => {
  const directory = await mkdtemp(join(tmpdir(), "sdk-release-policy-"));
  context.after(() => rm(directory, { force: true, recursive: true }));
  const sourcePath = join(directory, "package.json");
  const distDirectory = join(directory, "dist");
  const distPath = join(distDirectory, "package.json");
  const source = {
    name: PACKAGE_NAME,
    private: false,
    publishConfig: { access: "public" },
    version: "0.2.0",
  };
  const generated = {
    name: PACKAGE_NAME,
    version: "0.2.0",
    description: "SDK",
    private: false,
    exports: { ".": "./index.mjs" },
    publishConfig: { access: "public" },
  };
  await mkdir(distDirectory);
  await Promise.all([
    writeFile(sourcePath, `${JSON.stringify(source, null, 2)}\n`),
    writeFile(distPath, `${JSON.stringify(generated, null, 2)}\n`),
  ]);

  await rewriteGeneratedManifest({
    distPath,
    sourcePath,
    sourceVersion: "0.2.0",
    targetVersion: "0.2.0-staging.bbbbbbbbbbbb",
  });
  const rewritten = JSON.parse(await readFile(distPath, "utf8"));
  assert.equal(rewritten.version, "0.2.0-staging.bbbbbbbbbbbb");
  assert.deepEqual({ ...rewritten, version: generated.version }, generated);
  assert.deepEqual(JSON.parse(await readFile(sourcePath, "utf8")), source);

  await writeFile(
    distPath,
    `${JSON.stringify(
      { ...generated, publishConfig: { access: "public", provenance: true } },
      null,
      2,
    )}\n`,
  );
  await assert.rejects(
    rewriteGeneratedManifest({
      distPath,
      sourcePath,
      sourceVersion: "0.2.0",
      targetVersion: "0.2.0-staging.bbbbbbbbbbbb",
    }),
    /must not explicitly enable npm provenance/u,
  );

  await writeFile(distPath, `${JSON.stringify(generated, null, 2)}\n`);
  await assert.rejects(
    rewriteGeneratedManifest({
      distPath,
      sourcePath,
      sourceVersion: "0.1.9",
      targetVersion: "0.2.0",
    }),
    /Expected source version does not match/u,
  );
});
