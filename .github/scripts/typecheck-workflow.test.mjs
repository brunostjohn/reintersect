import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { promisify } from "node:util";

const execute = promisify(execFile);
const root = new URL("../../", import.meta.url);
const workflow = await readFile(new URL(".github/workflows/pr.yml", root), "utf8");
const typechecks = workflow.slice(workflow.indexOf("\n  typechecks:\n"));

const scriptFor = (label) => {
  const lines = typechecks.slice(typechecks.indexOf(label)).split("\n");
  const start = lines.findIndex((line) => line.trim() === "run: |");
  assert.notEqual(start, -1);
  const indentation = lines[start].length - lines[start].trimStart().length + 2;
  const end = lines.findIndex(
    (line, index) => index > start && line.trim() && line.search(/\S/u) < indentation,
  );
  return lines
    .slice(start + 1, end === -1 ? undefined : end)
    .map((line) => line.slice(indentation))
    .join("\n");
};

const fixture = async (t) => {
  const cwd = await mkdtemp(join(tmpdir(), "typecheck-workflow-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const bin = join(cwd, "bin");
  await mkdir(bin);
  await writeFile(
    join(bin, "pnpm"),
    `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$CALLS"
if [[ "$*" == *tsgo* ]]; then
  [[ "$*" != *broken/tsconfig.json* ]] || exit 2
else
  exit "\${TURBO_EXIT:-0}"
fi
`,
    { mode: 0o755 },
  );
  await writeFile(
    join(bin, "reviewdog"),
    `#!/usr/bin/env bash
cat >/dev/null
exit "\${REVIEWDOG_EXIT:-0}"
`,
    { mode: 0o755 },
  );
  const env = {
    ...process.env,
    PATH: `${bin}:${process.env.PATH}`,
    CALLS: join(cwd, "calls"),
    TSGO_CONCURRENCY: "2",
  };
  return {
    cwd,
    calls: () => readFile(env.CALLS, "utf8"),
    run: (script, overrides = {}) =>
      execute("bash", ["-e", "-o", "pipefail", "-c", script], {
        cwd,
        env: { ...env, ...overrides },
      }),
  };
};

test("every Svelte project detected by CI has an equivalent tsgo task", async () => {
  const projects = (
    await Promise.all(
      ["apps", "packages"].map(async (directory) => {
        const entries = await readdir(new URL(`${directory}/`, root), { withFileTypes: true });
        return Promise.all(
          entries
            .filter((entry) => entry.isDirectory())
            .map(async (entry) => {
              const path = `${directory}/${entry.name}`;
              const files = await readdir(new URL(`${path}/`, root));
              if (!files.includes("svelte.config.js")) return undefined;
              const manifest = JSON.parse(
                await readFile(new URL(`${path}/package.json`, root), "utf8"),
              );
              assert.match(
                manifest.scripts["typecheck:ci"],
                /svelte-check --tsgo --tsconfig /u,
                path,
              );
              return path;
            }),
        );
      }),
    )
  )
    .flat()
    .filter(Boolean);
  assert.ok(projects.includes("packages/facehash"));
  assert.ok(projects.includes("apps/dashboard"));
});

test("Svelte selection preserves every filter and compiler failure", async (t) => {
  const context = await fixture(t);
  for (const path of ["apps/first", "packages/second"]) {
    await mkdir(join(context.cwd, path), { recursive: true });
    await writeFile(
      join(context.cwd, path, "package.json"),
      JSON.stringify({
        scripts: { "typecheck:ci": "svelte-check --tsgo" },
      }),
    );
  }
  const env = { SVELTE_PATHS: "./apps/first\n./packages/second\n" };
  await context.run(scriptFor("id: svelte-typechecks"), env);
  assert.match(await context.calls(), /--filter=\.\/apps\/first --filter=\.\/packages\/second/u);
  await assert.rejects(
    context.run(scriptFor("id: svelte-typechecks"), {
      ...env,
      TURBO_EXIT: "2",
    }),
    { code: 2 },
  );
  await writeFile(join(context.cwd, "packages/second/package.json"), "{}");
  await assert.rejects(context.run(scriptFor("id: svelte-typechecks"), env), (error) => {
    assert.equal(error.code, 1);
    assert.match(error.stdout, /has svelte.config.js but no typecheck:ci script/u);
    return true;
  });
});

test("TypeScript compiler failures survive successful annotations", async (t) => {
  const context = await fixture(t);
  await writeFile(join(context.cwd, "ts-projects.txt"), "ok/tsconfig.json\nbroken/tsconfig.json\n");
  await assert.rejects(context.run(scriptFor("id: typescript-typechecks")), { code: 1 });
  assert.match(await context.calls(), /--project ok\/tsconfig.json/u);
  assert.match(await context.calls(), /--project broken\/tsconfig.json/u);
});

test("successful and empty TypeScript selections report success", async (t) => {
  const context = await fixture(t);
  for (const projects of ["ok/tsconfig.json\n", ""]) {
    await writeFile(join(context.cwd, "ts-projects.txt"), projects);
    await context.run(scriptFor("id: typescript-typechecks"));
  }
});

test("annotation failures fail the TypeScript step directly", async (t) => {
  const context = await fixture(t);
  await writeFile(join(context.cwd, "ts-projects.txt"), "ok/tsconfig.json\n");
  await assert.rejects(
    context.run(scriptFor("id: typescript-typechecks"), { REVIEWDOG_EXIT: "1" }),
    { code: 1 },
  );
});

test("compiler groups run sequentially even after Svelte failure", () => {
  assert.doesNotMatch(typechecks, /- parallel:/u);
  assert.match(typechecks, /id: typecheck-setup\n {8}uses: reviewdog\/action-setup@v1/u);
  assert.match(
    typechecks,
    /\n {6}- name: Typecheck Svelte[\s\S]*\n {6}- name: Typecheck TypeScript/u,
  );
  assert.match(
    typechecks,
    /id: typescript-typechecks\n {8}if: \$\{\{ !cancelled\(\) && steps.typecheck-setup.outcome == 'success' \}\}/u,
  );
  assert.match(typechecks, /if: \$\{\{ steps.detect.outputs.svelte_paths != '' \}\}/u);
  assert.match(scriptFor("id: svelte-typechecks"), /--concurrency=4/u);
  assert.match(typechecks, /TSGO_CONCURRENCY: 2/u);
  const annotate = typechecks.slice(typechecks.indexOf("- name: Annotate Svelte errors"));
  assert.match(
    annotate,
    /if: \$\{\{ failure\(\) && steps.svelte-typechecks.outcome == 'failure' \}\}/u,
  );
  assert.doesNotMatch(
    typechecks.slice(0, typechecks.indexOf("- name: Annotate Svelte errors")),
    /continue-on-error/u,
  );
  assert.match(annotate, /failOnError: false/u);
  assert.match(annotate, /filterChanges: false/u);
  assert.match(annotate, /tsgo: true/u);
});
