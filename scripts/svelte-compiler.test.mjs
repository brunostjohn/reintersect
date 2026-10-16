import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const require = createRequire(new URL("../apps/dashboard/package.json", import.meta.url));
const checker = require.resolve("svelte-check/bin/svelte-check");

for (const scenario of ["valid", "type error", "compiler killed", "compiler failed"]) {
  test(`Svelte upstream compiler integration: ${scenario}`, () => {
    const cwd = mkdtempSync(join(tmpdir(), "reintersect-svelte-compiler-"));
    try {
      symlinkSync(join(root, "apps/dashboard/node_modules"), join(cwd, "node_modules"), "junction");
      writeFileSync(join(cwd, "package.json"), JSON.stringify({ type: "module" }));
      writeFileSync(
        join(cwd, "tsconfig.json"),
        JSON.stringify({
          compilerOptions: {
            target: "ESNext",
            module: "ESNext",
            moduleResolution: "Bundler",
            strict: true,
            skipLibCheck: true,
            types: [],
          },
          include: ["*.svelte"],
        }),
      );
      const value = scenario === "type error" ? "42" : '"hello"';
      writeFileSync(
        join(cwd, "Example.svelte"),
        `<script lang="ts">const value: string = ${value};</script><p>{value}</p>`,
      );
      const env = { ...process.env };
      delete env.SVELTE_LS_TSGO_PACKAGE;
      if (scenario.startsWith("compiler")) {
        const compiler = join(cwd, "compiler");
        mkdirSync(compiler);
        writeFileSync(
          join(compiler, "package.json"),
          JSON.stringify({ bin: { tsgo: "tsgo.cjs" } }),
        );
        writeFileSync(
          join(compiler, "tsgo.cjs"),
          scenario === "compiler killed"
            ? 'process.kill(process.pid, "SIGKILL");'
            : 'console.error("Compiler unavailable"); process.exit(1);',
        );
        env.SVELTE_LS_TSGO_PACKAGE = compiler;
      }
      const result = spawnSync(
        process.execPath,
        [checker, "--tsgo", "--workspace", cwd, "--tsconfig", "./tsconfig.json"],
        { cwd, env, encoding: "utf8", timeout: 30_000 },
      );
      const output = `${result.stdout}\n${result.stderr}`;
      assert.equal(result.error, undefined);
      assert.equal(result.status, scenario === "valid" ? 0 : 1, output);
      if (scenario === "type error")
        assert.match(output, /Type 'number' is not assignable to type 'string'/);
      if (scenario.startsWith("compiler")) assert.match(output, /TypeScript compiler failed/);
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });
}
