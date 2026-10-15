import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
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
  assert.match(workflow, /if \[ "\$SHARDS_RESULT" != "success" \]/);
  assert.match(read(".gitignore"), /^test-reports\/$/m);
});
