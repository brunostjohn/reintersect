import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { createLeafImportIndex, findLeafImports, formatLeafImportReport } from "./leaf-imports.mjs";

const fixture = (t, overrides = {}) => {
  const directory = mkdtempSync(join(tmpdir(), "leaf-imports-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const files = {
    "package.json": JSON.stringify({
      name: "@fixture/ui",
      imports: { "#*": "./src/*.ts" },
      exports: {
        ".": "./src/index.ts",
        "./utils": { types: "./src/utils.ts", default: "./src/utils.ts" },
        "./other": "./src/other.ts",
      },
    }),
    "src/index.ts": 'export * from "#utils"; export * from "./other";',
    "src/utils.ts": "export const cn = () => ''; export interface Props { size: number }",
    "src/other.ts": "export const Button = 1;",
    ...overrides,
  };
  for (const [file, code] of Object.entries(files)) {
    mkdirSync(dirname(join(directory, file)), { recursive: true });
    writeFileSync(join(directory, file), code);
  }

  const index = createLeafImportIndex([join(directory, "package.json")]);
  return (code, file = "consumer.ts") => findLeafImports({ file, code, index });
};

test("finds same-origin named and type imports through package alias reexports", (t) => {
  const inspect = fixture(t);
  assert.deepEqual(inspect('import { cn as classes, type Props } from "@fixture/ui";'), [
    { line: 1, name: "cn", from: "@fixture/ui", to: "@fixture/ui/utils" },
    { line: 1, name: "Props", from: "@fixture/ui", to: "@fixture/ui/utils" },
  ]);
});

test("reports both Svelte scripts with original lines and ignores markup and comments", (t) => {
  const inspect = fixture(t);
  const code =
    '<script module>\nimport type { Props } from "@fixture/ui";\n</script>\n<script>\n// import { Button } from "@fixture/ui";\nimport { cn } from "@fixture/ui";\n</script>\n<p>import { Button } from "@fixture/ui";</p>';
  assert.deepEqual(
    inspect(code, "Component.svelte").map(({ line, name }) => ({ line, name })),
    [
      { line: 2, name: "Props" },
      { line: 6, name: "cn" },
    ],
  );
});

test("does not suggest inaccessible, default, namespace, or already narrow imports", (t) => {
  const inspect = fixture(t, {
    "src/other.ts": 'export const Button = 1; export * from "./private";',
    "src/private.ts": "export const internal = 1;",
  });
  assert.deepEqual(inspect('import { cn } from "@fixture/ui/utils";'), []);
  assert.deepEqual(inspect('import * as UI from "@fixture/ui";'), []);
  assert.deepEqual(inspect('import UI from "@fixture/ui";'), []);
  assert.deepEqual(inspect('import { internal } from "@fixture/ui/other";'), []);
});

test("does not confuse distinct symbols with the same exported name", (t) => {
  const inspect = fixture(t, { "src/other.ts": "export const cn = 1;" });
  assert.deepEqual(inspect('import { cn } from "@fixture/ui";'), []);
});

test("follows named reexports without treating changed public names as interchangeable", (t) => {
  const inspect = fixture(t, { "src/index.ts": 'export { cn, Props as Options } from "./utils";' });
  assert.equal(inspect('import { cn } from "@fixture/ui";')[0].to, "@fixture/ui/utils");
  assert.deepEqual(inspect('import type { Options } from "@fixture/ui";'), []);
});

test("skips export cycles rather than mistaking a truncated traversal for a smaller graph", (t) => {
  const inspect = fixture(t, {
    "src/index.ts": 'export * from "./utils"; export * from "./missing";',
    "src/utils.ts": 'export * from "./index"; export const cn = 1;',
  });
  assert.deepEqual(inspect('import { cn } from "@fixture/ui";'), []);
});

test("does not suggest type-only reexports for runtime values", (t) => {
  const inspect = fixture(t, {
    "src/index.ts": 'export * from "./original"; export * from "./utils";',
    "src/original.ts": "export class Thing {}",
    "src/utils.ts": 'export type { Thing } from "./original";',
  });
  assert.deepEqual(inspect('import { Thing } from "@fixture/ui";'), []);
});

test("skips divergent conditional exports instead of treating declarations as runtime identity", (t) => {
  const inspect = fixture(t, {
    "package.json": JSON.stringify({
      name: "@fixture/ui",
      exports: {
        ".": "./src/index.ts",
        "./utils": { types: "./src/utils.ts", default: "./src/other.ts" },
      },
    }),
    "src/index.ts": 'export * from "./utils";',
  });
  assert.deepEqual(inspect('import { cn } from "@fixture/ui";'), []);
});

test("ignores HTML-commented scripts while retaining real script line numbers", (t) => {
  const inspect = fixture(t);
  const code =
    '<!-- <script>import { Button } from "@fixture/ui";</script> -->\n<script>\nimport { cn } from "@fixture/ui";\n</script>';
  assert.deepEqual(
    inspect(code, "Component.svelte").map(({ line, name }) => ({ line, name })),
    [{ line: 3, name: "cn" }],
  );
});

test("bounds default output and shows every suggestion for explicitly selected files", () => {
  const findings = Array.from({ length: 25 }, (_, index) => ({
    file: `component-${index}.ts`,
    line: 1,
    name: "cn",
    from: "@fixture/ui",
    to: "@fixture/ui/utils",
  }));
  const summary = formatLeafImportReport({ findings, explicitFiles: false });
  assert.match(summary, /component-19\.ts:1: info:/);
  assert.doesNotMatch(summary, /component-20\.ts/);
  assert.match(summary, /25 symbol suggestion\(s\); showing 20/);
  assert.match(summary, /pnpm lint:imports <file\.\.\.>/);
  const selected = formatLeafImportReport({ findings, explicitFiles: true });
  assert.match(selected, /component-24\.ts:1: info:/);
  assert.match(selected, /showing 25/);
});
