import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execute = promisify(execFile);
const root = new URL("../../", import.meta.url);
const workflow = await readFile(new URL(".github/workflows/pr.yml", root), "utf8");
const typechecks = workflow.slice(workflow.indexOf("\n  typechecks:\n"));
const groups = [
  ...typechecks.matchAll(
    /node \.github\/scripts\/typecheck-group\.mjs (\d+)\n((?: {10}(?:apps|packages)\/[^\n]+\n)+)/gu,
  ),
];
const commands = [
  ...groups.flatMap(([, , paths]) =>
    paths
      .trim()
      .split(/\s+/u)
      .map((path) => [undefined, path, "typecheck:ci"]),
  ),
  ...typechecks.matchAll(/run: bash \.github\/scripts\/typecheck-package\.sh (\S+) (\S+)/gu),
];
const scripts = Object.fromEntries(
  await Promise.all(
    ["typecheck-package", "annotate-typechecks"].map(async (name) => [
      name,
      await readFile(new URL(`.github/scripts/${name}.sh`, root), "utf8"),
    ]),
  ),
);

const fixture = async (t) => {
  const cwd = await mkdtemp(join(tmpdir(), "typecheck-workflow-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  await mkdir(join(cwd, "bin"));
  await mkdir(join(cwd, "apps/example"), { recursive: true });
  for (const [name, script] of Object.entries({
    pnpm: 'printf "%s\\n" "$*" >> "$CALLS"; echo "src/example.ts(1,1): error TS2322: example"; exit "$COMPILER_EXIT"',
    reviewdog: 'printf "%s\\n" "$PWD $*" >> "$ANNOTATIONS"; cat >/dev/null; exit "$REVIEWDOG_EXIT"',
  })) {
    await writeFile(join(cwd, "bin", name), `#!/usr/bin/env bash\n${script}\n`, { mode: 0o755 });
  }
  return {
    cwd,
    run: (name, args = [], env = {}) =>
      execute("bash", ["-c", scripts[name], name, ...args], {
        cwd,
        env: {
          ...process.env,
          COMPILER_EXIT: "0",
          REVIEWDOG_EXIT: "0",
          PATH: `${cwd}/bin:${process.env.PATH}`,
          RUNNER_TEMP: cwd,
          CALLS: `${cwd}/calls`,
          ANNOTATIONS: `${cwd}/annotations`,
          ...env,
        },
      }),
  };
};

const groupFixture = async (t) => {
  const cwd = await mkdtemp(join(tmpdir(), "typecheck-group-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  await mkdir(join(cwd, "bin"));
  await writeFile(
    join(cwd, "bin/pnpm"),
    `#!${process.execPath}
const fs = require("node:fs");
const args = process.argv.slice(2);
fs.writeFileSync("calls", JSON.stringify(args));
const tasks = args.filter(arg => arg.startsWith("--filter=./")).map(arg => {
  const directory = arg.slice("--filter=./".length);
  fs.mkdirSync(directory, { recursive: true });
  const logFile = directory + "/compiler.log";
  fs.writeFileSync(logFile, "src/example.ts(1,1): error TS2322: example");
  return { task: "typecheck:ci", directory, logFile, cache: {status: "HIT"},
    execution: {exitCode: Number(process.env.COMPILER_EXIT), startTime: 1000, endTime: 2000}};
});
if (process.env.OMIT_TASK) tasks.pop();
if (!process.env.OMIT_SUMMARY) fs.writeFileSync(".turbo/runs/new.json", JSON.stringify({tasks}));
process.exit(Number(process.env.COMPILER_EXIT));
`,
    { mode: 0o755 },
  );
  return {
    cwd,
    run: (env = {}) =>
      execute(
        process.execPath,
        [
          fileURLToPath(new URL(".github/scripts/typecheck-group.mjs", root)),
          "4",
          "apps/one",
          "apps/two",
        ],
        {
          cwd,
          env: {
            ...process.env,
            PATH: `${cwd}/bin:${process.env.PATH}`,
            PROJECTS: '["apps/one"]',
            COMPILER_EXIT: "0",
            RUNNER_TEMP: cwd,
            GITHUB_STEP_SUMMARY: `${cwd}/summary`,
            ...env,
          },
        },
      ),
  };
};

test("one graph selects affected packages and preserves per-package cached results", async (t) => {
  const context = await groupFixture(t);
  await context.run();
  const args = JSON.parse(await readFile(join(context.cwd, "calls"), "utf8"));
  assert.ok(args.includes("--filter=./apps/one"));
  assert.ok(!args.includes("--filter=./apps/two"));
  assert.ok(args.includes("--concurrency=4"));
  assert.ok(args.includes("--continue=dependencies-successful"));
  assert.ok(!args.includes("--only"));
  assert.equal(
    await readFile(join(context.cwd, "typecheck-logs/apps/one/typecheck-ci.status"), "utf8"),
    "0",
  );
  assert.match(
    await readFile(join(context.cwd, "typecheck-logs/apps/one/typecheck-ci.log"), "utf8"),
    /TS2322/u,
  );
  assert.match(await readFile(join(context.cwd, "summary"), "utf8"), /apps\/one \| 0 \| 1 \| HIT/u);
});

test("empty affected groups do not accidentally run the whole repository", async (t) => {
  const context = await groupFixture(t);
  await context.run({ PROJECTS: "[]" });
  await assert.rejects(readFile(join(context.cwd, "calls")), { code: "ENOENT" });
});

test("compiler failures and missing results cannot produce a green group", async (t) => {
  for (const env of [{ COMPILER_EXIT: "2" }, { OMIT_TASK: "1" }, { OMIT_SUMMARY: "1" }]) {
    const context = await groupFixture(t);
    await assert.rejects(context.run({ PROJECTS: '["*"]', ...env }), (error) => error.code > 0);
  }
});

const assertNestedCoverage = async ({ files, path, manifest, covered }) => {
  for (const nested of files.filter(
    (file) => file.isDirectory() && !["node_modules", ".svelte-kit"].includes(file.name),
  )) {
    const children = await readdir(new URL(`${path}/${nested.name}/`, root));
    if (!children.includes("tsconfig.json") || children.includes("svelte.config.js")) continue;
    const task = nested.name === "e2e" ? "typecheck:e2e" : "typecheck:ci";
    assert.ok(covered.has(`${path}:${task}`), `${path}/${nested.name}`);
    assert.match(
      manifest.scripts[task],
      new RegExp(`(?:-p|--project) ${nested.name}(?:/tsconfig.json)?(?: |$)`),
      `${path}/${nested.name}`,
    );
  }
};

test("groups cover every previously discovered project and nested tsconfig", async () => {
  const covered = new Set(commands.map(([, path, task]) => `${path}:${task}`));
  assert.equal(covered.size, commands.length);
  for (const directory of ["apps", "packages"]) {
    for (const entry of await readdir(new URL(`${directory}/`, root), { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const path = `${directory}/${entry.name}`;
      if (path === "packages/database") continue;
      const files = await readdir(new URL(`${path}/`, root), { withFileTypes: true });
      const names = files.map((file) => file.name);
      if (!(names.includes("tsconfig.json") || names.includes("svelte.config.js"))) continue;
      const manifest = JSON.parse(await readFile(new URL(`${path}/package.json`, root), "utf8"));
      assert.ok(covered.has(`${path}:typecheck:ci`), path);
      const heavy =
        names.includes("svelte.config.js") ||
        ["apps/backend", "apps/background-jobs", "apps/mobile", "packages/zero"].includes(path);
      assert.equal(groups[0][2].trim().split(/\s+/u).includes(path), heavy, path);
      assert.ok(manifest.scripts["typecheck:ci"], path);
      await assertNestedCoverage({ files, path, manifest, covered });
    }
  }
  assert.ok(covered.has("apps/dashboard:typecheck:e2e"));
  assert.ok(covered.has("apps/shared:typecheck:e2e"));
});

test("bounded groups and nested checks retain successful setup and affected selection", () => {
  assert.deepEqual(
    groups.map(([, concurrency]) => Number(concurrency)),
    [4, 8],
  );
  const checks = typechecks.split(/\n\s+- name: Typecheck /u).slice(1);
  assert.equal(checks.length, 4);
  for (const check of checks) {
    const condition = check.split("\n").find((line) => line.trimStart().startsWith("if:"));
    assert.match(condition, /!cancelled\(\) && steps.typecheck-setup.outcome == 'success'/u);
    if (check.includes("typecheck-group.mjs")) {
      assert.match(check, /PROJECTS: \$\{\{ steps.detect.outputs.projects \}\}/u);
    } else {
      const [, path] = check.match(/typecheck-package.sh (\S+)/u);
      assert.ok(condition.includes("contains(fromJSON(steps.detect.outputs.projects), '*')"));
      assert.ok(condition.includes(`contains(fromJSON(steps.detect.outputs.projects), '${path}')`));
    }
  }
  assert.doesNotMatch(typechecks.split("- name: Annotate Svelte errors")[0], /continue-on-error/u);
  assert.match(typechecks, /if \[ "\$PR_BASE" = "main" \]; then args\+=\(--full\)/u);
  assert.match(typechecks, /pnpm --silent typecheck:changed "\$\{args\[@\]\}"/u);
});

test("typechecks plan before expensive prerequisites and skip them for empty selection", () => {
  const steps = typechecks.split(/\n {6}- /u).slice(1);
  const planner = steps.findIndex((step) => step.startsWith("name: Install typecheck planner"));
  const selection = steps.findIndex((step) => step.startsWith("name: Select affected typecheck"));
  assert.ok(planner >= 0 && planner < selection);
  assert.match(
    steps[planner],
    /pnpm --filter reintersect --filter '@reintersect\/dev-stack\.\.\.' install --frozen-lockfile/u,
  );
  for (const name of ["Install dependencies", "Codegen everything", "Set up reviewdog"]) {
    const index = steps.findIndex((step) => step.startsWith(`name: ${name}`));
    assert.ok(index > selection, name);
    assert.match(steps[index], /if: \$\{\{ steps\.detect\.outputs\.projects != '\[\]' \}\}/u);
  }
  assert.doesNotMatch(typechecks, /pnpm make-jsons/u);
  assert.match(
    steps.find((step) => step.startsWith("name: Test TypeScript annotation severities")),
    /if: \$\{\{ steps\.typecheck-setup\.outcome == 'success' \}\}/u,
  );
});

test("compiler failures remain visible and fail their package step", async (t) => {
  const context = await fixture(t);
  await assert.rejects(
    context.run("typecheck-package", ["apps/example", "typecheck:ci"], { COMPILER_EXIT: "137" }),
    (error) => {
      assert.equal(error.code, 137);
      assert.match(error.stdout, /TS2322/u);
      return true;
    },
  );
  await context.run("annotate-typechecks");
  assert.match(
    await readFile(join(context.cwd, "annotations"), "utf8"),
    /apps\/example -name=TypeScript typechecks/u,
  );
});

test("annotation failure is retained without suppressing later reporters", async (t) => {
  const context = await fixture(t);
  await context.run("typecheck-package", ["apps/example", "typecheck:ci"]);
  await context.run("typecheck-package", ["apps/example", "typecheck:e2e"]);
  await assert.rejects(context.run("annotate-typechecks", [], { REVIEWDOG_EXIT: "1" }), {
    code: 1,
  });
  assert.equal(
    (await readFile(join(context.cwd, "annotations"), "utf8")).trim().split("\n").length,
    2,
  );
});

test("Svelte logs are excluded from tsc reporter while nested E2E logs remain covered", async (t) => {
  const context = await fixture(t);
  await writeFile(join(context.cwd, "apps/example/svelte.config.js"), "");
  await context.run("typecheck-package", ["apps/example", "typecheck:ci"]);
  await context.run("typecheck-package", ["apps/example", "typecheck:e2e"]);
  await context.run("annotate-typechecks");
  assert.equal(
    (await readFile(join(context.cwd, "annotations"), "utf8")).trim().split("\n").length,
    1,
  );
});

test("empty annotation selection succeeds", async (t) => {
  await (await fixture(t)).run("annotate-typechecks");
});

test("TypeScript tasks preserve dependency-aware Turbo caching and compiler exit", async (t) => {
  const context = await fixture(t);
  await assert.rejects(
    context.run("typecheck-package", ["apps/example", "typecheck:ci"], { COMPILER_EXIT: "2" }),
    { code: 2 },
  );
  const calls = await readFile(join(context.cwd, "calls"), "utf8");
  assert.match(calls, /exec turbo run typecheck:ci --filter=\.\/apps\/example --concurrency=1/u);
  assert.doesNotMatch(calls, /--only/u);
  await writeFile(join(context.cwd, "apps/example/svelte.config.js"), "");
  await context.run("typecheck-package", ["apps/example", "typecheck:ci"]);
  assert.equal((await readFile(join(context.cwd, "calls"), "utf8")).trim().split("\n").length, 2);
});

test("Svelte annotations select failed packages only, including full selection", async (t) => {
  const context = await fixture(t);
  await mkdir(join(context.cwd, "packages"));
  await writeFile(join(context.cwd, "apps/example/svelte.config.js"), "");
  const [selector] = typechecks
    .split("- name: Select Svelte annotation paths")[1]
    .split("- name: Annotate Svelte errors");
  const script = selector
    .split("run: |\n")[1]
    .split("\n")
    .map((line) => line.slice(10))
    .join("\n");
  const output = join(context.cwd, "output");
  const select = async (projects) => {
    await writeFile(output, "");
    await execute("bash", ["-e", "-c", script], {
      cwd: context.cwd,
      env: {
        ...process.env,
        PROJECTS: JSON.stringify(projects),
        RUNNER_TEMP: context.cwd,
        GITHUB_OUTPUT: output,
      },
    });
    return readFile(output, "utf8");
  };
  assert.doesNotMatch(await select(["*"]), /apps\/example/u);
  await context.run("typecheck-package", ["apps/example", "typecheck:ci"]);
  assert.doesNotMatch(await select(["*"]), /apps\/example/u);
  await assert.rejects(
    context.run("typecheck-package", ["apps/example", "typecheck:ci"], { COMPILER_EXIT: "2" }),
  );
  assert.match(await select(["*"]), /apps\/example/u);
  assert.match(await select(["apps/example"]), /apps\/example/u);
  assert.doesNotMatch(await select([]), /apps\/example/u);
});

test("typecheck caches include the root compiler configuration", async () => {
  const turbo = JSON.parse(await readFile(new URL("turbo.json", root), "utf8"));
  assert.ok(turbo.tasks["typecheck:ci"].inputs.includes("$TURBO_ROOT$/tsconfig.json"));
  assert.ok(turbo.tasks["typecheck:ci"].inputs.includes("$TURBO_DEFAULT$"));
});
