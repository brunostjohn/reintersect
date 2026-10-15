import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

const root = new URL("../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");
const config = (path) => JSON.parse(read(path));
const tasks = ["test:ci", "test:changed:ci"];

for (const task of tasks) {
  test(`${task} caches reports and separates reporter and coverage modes`, () => {
    const definition = config("turbo.json").tasks[task];

    assert.equal(definition.cache, true);
    assert.ok(definition.dependsOn.includes("transit"));
    assert.ok(definition.outputs.includes("test-reports/**"));
    assert.ok(definition.outputs.includes("coverage/**"));
    for (const variable of ["GITHUB_ACTIONS", "CI_USE_COVERAGE", "INFISICAL_PROJECT_ID"]) {
      assert.ok(definition.env.includes(variable), variable);
      assert.ok(!definition.passThroughEnv.includes(variable), variable);
    }
    for (const secret of ["GITHUB_TOKEN", "INFISICAL_TOKEN"]) {
      assert.ok(definition.passThroughEnv.includes(secret), secret);
      assert.ok(!definition.env.includes(secret), secret);
    }
  });

  test(`${task} includes external fixtures and source-reading contracts`, () => {
    const inputs = [
      ["apps/backend", "packages/zero/src/__test__/**"],
      ["apps/backend", "packages/database/prisma/migrations/**"],
      ["apps/background-jobs", "packages/zero/src/__test__/**"],
      ["packages/agent-memory", "packages/zero/src/__test__/**"],
      ["packages/effect", "sandbox/**"],
      ["packages/dev-stack", "apps/backend/src/**"],
    ];

    for (const [owner, input] of inputs) {
      const definition = config(`${owner}/turbo.json`).tasks[task];

      assert.ok(definition.inputs.includes("$TURBO_DEFAULT$"), owner);
      assert.ok(definition.inputs.includes(`$TURBO_ROOT$/${input}`), `${owner}: ${input}`);
    }
    assert.deepEqual(config("apps/preview-url-proxy/turbo.json").tasks[task].dependsOn, [
      "transit",
    ]);
  });
}

test("every package JUnit reporter writes inside the cached package output", () => {
  const files = ["apps", "packages"].flatMap((directory) =>
    readdirSync(new URL(`${directory}/`, root), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .flatMap((entry) => {
        const packagePath = `${directory}/${entry.name}`;

        return readdirSync(new URL(`${packagePath}/`, root))
          .filter((name) => /^(vite|vitest)\.config\.[cm]?[jt]s$/.test(name))
          .map((name) => `${packagePath}/${name}`);
      }),
  );
  const reporters = files.filter((file) => /junit:/.test(read(file)));

  assert.ok(reporters.length > 0);
  for (const file of reporters) {
    assert.match(read(file), /junit: "test-reports\/junit\.xml"/, file);
    assert.doesNotMatch(read(file), /junit: "\.\.\//, file);
  }
});

test("artifact collection includes cached package reports and retains the shard gate", () => {
  const workflow = read(".github/workflows/pr.yml");

  assert.match(workflow, /apps\/\*\/test-reports\/\*\.xml/);
  assert.match(workflow, /packages\/\*\/test-reports\/\*\.xml/);
  assert.match(workflow, /files: unit-test-results\/\*\*\/\*\.xml/);
  assert.match(
    workflow,
    /if \[ "\$PLAN_RESULT" != "success" \] \|\| \[ "\$SHARDS_RESULT" != "success" \]/,
  );
  assert.match(read(".gitignore"), /^test-reports\/$/m);
});

test("effect build excludes its overridden heap option from the cache key", () => {
  const {
    tasks: { build: rootBuild },
  } = config("turbo.json");
  const {
    tasks: { build: dashboardBuild },
  } = config("apps/dashboard/turbo.json");
  const {
    tasks: { build: effectBuild },
  } = config("packages/effect/turbo.json");
  const effectBuildScript = config("packages/effect/package.json").scripts["build:task"];

  assert.ok(rootBuild.env.includes("NODE_OPTIONS"));
  assert.ok(dashboardBuild.env.includes("NODE_OPTIONS"));
  assert.ok(effectBuild.env.includes("$TURBO_EXTENDS$"));
  assert.ok(effectBuild.env.includes("!NODE_OPTIONS"));
  assert.equal(effectBuildScript, "NODE_OPTIONS=--max-old-space-size=8192 tsdown");

  for (const owner of ["apps/backend", "apps/background-jobs"]) {
    const {
      tasks: {
        build: { env },
      },
    } = config(`${owner}/turbo.json`);

    assert.ok(env.includes("BUN_VERSION"), `${owner}: BUN_VERSION`);
    assert.ok(env.includes("RAILWAY_GIT_COMMIT_SHA"), `${owner}: RAILWAY_GIT_COMMIT_SHA`);
  }
});

test("packed runners retain failure and preserve reports from every logical shard", () => {
  const workflow = read(".github/workflows/pr.yml");
  const [, remaining] = workflow.split("  run-unit-test-shards:\n");
  const [job] = remaining.split("  run-unit-tests:\n");
  const [, runStep] = job.split("      - name: Run tests 🧪\n        run: |\n");
  const [body] = runStep.split("        env:\n");
  const script = body.replace(/^ {10}/gm, "");
  const directory = mkdtempSync(join(tmpdir(), "packed-unit-reports-"));
  try {
    mkdirSync(join(directory, "bin"));
    writeFileSync(
      join(directory, "bin/pnpm"),
      `#!/bin/bash
mkdir -p packages/fixture/test-reports test-results/nested
shard="\${@: -1}"
printf '%s' "$shard" > packages/fixture/test-reports/junit.xml
printf '%s' "$shard" > test-results/nested/junit.xml
if [ "$shard" = "1/2" ]; then exit 7; fi
`,
      { mode: 0o755 },
    );
    const result = spawnSync(
      "bash",
      ["--noprofile", "--norc", "-e", "-o", "pipefail", "-c", script],
      {
        cwd: directory,
        env: {
          ...process.env,
          RUNNER_TEMP: directory,
          UNIT_TEST_SHARDS: "1/2 2/2",
          PATH: `${directory}/bin:${process.env.PATH}`,
        },
        encoding: "utf8",
      },
    );
    assert.equal(result.status, 1, result.stderr);
    for (const shard of [1, 2]) {
      assert.equal(
        readFileSync(
          join(directory, `unit-test-reports/${shard}/test-results/nested/junit.xml`),
          "utf8",
        ),
        `${shard}/2`,
      );
      assert.equal(
        readFileSync(
          join(directory, `unit-test-reports/${shard}/packages/fixture/test-reports/junit.xml`),
          "utf8",
        ),
        `${shard}/2`,
      );
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
