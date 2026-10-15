import assert from "node:assert/strict";
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { test } from "node:test";
import { createVitest } from "vitest/node";

const fixtures = {
  "changed.ts": "export const value = 1;",
  "other.ts": "export const value = 2;",
  "setup.ts": 'import "./setup-dependency.ts";',
  "setup-dependency.ts": "export const value = 3;",
  "global-setup.ts": 'import "./global-setup-dependency.ts"; export default () => {};',
  "global-setup-dependency.ts": "export const value = 4;",
  "middle.ts": 'export { value } from "./changed.ts";',
  "cycle-a.ts": 'import "./cycle-b.ts"; export const a = 1;',
  "cycle-b.ts": 'import "./cycle-a.ts"; export { value } from "./changed.ts";',
  "direct.test.ts": 'import "./changed.ts";',
  "transitive.test.ts": 'import "./middle.ts";',
  "dynamic.test.ts": 'export const load = () => import("./changed.ts");',
  "cycle.test.ts": 'import "./cycle-a.ts";',
  "unrelated.test.ts": 'import "./other.ts";',
  "automocked.test.ts":
    'import { vi } from "vitest"; vi.mock("./middle.ts"); import "./middle.ts";',
  "partial.test.ts":
    'import { vi } from "vitest"; vi.mock("./middle.ts", async (importOriginal) => ({ ...await importOriginal() })); import "./middle.ts";',
  "actual.test.ts":
    'import { vi } from "vitest"; vi.mock("./middle.ts", () => ({ value: 0 })); export const actual = vi.importActual("./middle.ts");',
  "restored.test.ts":
    'import { vi } from "vitest"; vi.mock("./middle.ts", () => ({ value: 0 })); vi.unmock("./middle.ts"); import "./middle.ts";',
  "spy.test.ts":
    'import { vi } from "vitest"; vi.mock("./middle.ts", { spy: true }); import "./middle.ts";',
  "mocked.test.ts":
    'import { vi } from "vitest"; vi.mock("./middle.ts", () => ({ value: 0 })); import "./middle.ts";',
};

test("related discovery preserves affected files", async (t) => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "vitest-related-")));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, "src"));
  await mkdir(join(root, "node_modules"));
  await symlink(
    await realpath(new URL("../node_modules/vitest", import.meta.url)),
    join(root, "node_modules/vitest"),
  );
  for (const [file, source] of Object.entries(fixtures)) {
    await writeFile(join(root, "src", file), source);
  }
  const context = await createVitest("test", {
    root,
    config: false,
    watch: false,
    related: [join(root, "src/changed.ts")],
    maxWorkers: 1,
    setupFiles: [join(root, "src/setup.ts")],
    globalSetup: [join(root, "src/global-setup.ts")],
  });
  t.after(() => context.close());

  const selected = await context.getRelevantTestSpecifications();
  assert.deepEqual(selected.map((spec) => relative(root, spec.moduleId)).toSorted(), [
    "src/actual.test.ts",
    "src/automocked.test.ts",
    "src/cycle.test.ts",
    "src/direct.test.ts",
    "src/dynamic.test.ts",
    "src/partial.test.ts",
    "src/restored.test.ts",
    "src/spy.test.ts",
    "src/transitive.test.ts",
  ]);

  context.config.related = [join(root, "src/unrelated.test.ts")];
  assert.deepEqual(
    (await context.getRelevantTestSpecifications()).map((spec) => relative(root, spec.moduleId)),
    ["src/unrelated.test.ts"],
  );
  context.config.related = [join(root, "src/setup-dependency.ts")];
  assert.equal((await context.getRelevantTestSpecifications()).length, 11);
  context.config.related = [join(root, "src/global-setup-dependency.ts")];
  assert.equal((await context.getRelevantTestSpecifications()).length, 11);
  context.config.related = [join(root, "src/absent.ts")];
  assert.deepEqual(await context.getRelevantTestSpecifications(), []);
  context.config.related = [];
  assert.deepEqual(await context.getRelevantTestSpecifications(), []);
  context.config.forceRerunTriggers = ["**/force-trigger.ts"];
  context.config.related = [join(root, "force-trigger.ts")];
  assert.equal((await context.getRelevantTestSpecifications()).length, 11);
  context.config.related = undefined;
  assert.equal((await context.getRelevantTestSpecifications()).length, 11);
});
