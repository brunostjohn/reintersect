import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = new URL("../", import.meta.url);
const LAUNCHER = readFileSync(new URL("scripts/run-build.mjs", ROOT), "utf8");
const ROOT_PACKAGE = JSON.parse(readFileSync(new URL("package.json", ROOT), "utf8"));
const BUILD = JSON.parse(readFileSync(new URL("turbo.json", ROOT), "utf8")).tasks.build;
const TURBO = fileURLToPath(new URL("node_modules/.bin/turbo", ROOT));

test("heap changes reuse builds; semantic options invalidate them; misses receive both", () => {
  const cwd = mkdtempSync(join(tmpdir(), "build-heap-"));
  try {
    writeFileSync(join(cwd, ".gitignore"), ".turbo/\nresult.json\n");
    mkdirSync(join(cwd, "scripts"));
    mkdirSync(join(cwd, "packages/probe"), { recursive: true });
    writeFileSync(join(cwd, "scripts/run-build.mjs"), LAUNCHER);
    writeFileSync(
      join(cwd, "package.json"),
      JSON.stringify({
        name: "heap-fixture",
        private: true,
        packageManager: `pnpm@${ROOT_PACKAGE.engines.pnpm}`,
      }),
    );
    writeFileSync(join(cwd, "pnpm-workspace.yaml"), 'packages:\n  - "packages/*"\n');
    writeFileSync(
      join(cwd, "pnpm-lock.yaml"),
      "lockfileVersion: '9.0'\nimporters:\n  .: {}\n  packages/probe: {}\n",
    );
    writeFileSync(
      join(cwd, "turbo.json"),
      JSON.stringify({
        tasks: {
          build: {
            inputs: BUILD.inputs,
            env: BUILD.env,
            passThroughEnv: BUILD.passThroughEnv,
            outputs: ["result.json"],
          },
        },
      }),
    );
    writeFileSync(
      join(cwd, "packages/probe/package.json"),
      JSON.stringify({
        name: "probe",
        scripts: { build: "node ../../scripts/run-build.mjs", "build:task": "node probe.cjs" },
      }),
    );
    writeFileSync(
      join(cwd, "packages/probe/probe.cjs"),
      'require("node:fs").writeFileSync("result.json", JSON.stringify({ options: process.env.NODE_OPTIONS, args: process.argv.slice(2) }));',
    );
    const run = (heap, options, extra = []) => {
      const result = spawnSync(
        TURBO,
        ["run", "build", "--cache=local:rw", "--output-logs=full", ...extra],
        {
          cwd,
          encoding: "utf8",
          env: {
            ...process.env,
            TURBO_TELEMETRY_DISABLED: "1",
            BUILD_NODE_HEAP_MB: heap,
            NODE_OPTIONS: options,
          },
        },
      );
      assert.equal(result.status, 0, result.stderr + result.stdout);
      return result.stdout;
    };
    const readResult = () =>
      JSON.parse(readFileSync(join(cwd, "packages/probe/result.json"), "utf8"));
    run("256", "--conditions=first");
    assert.equal(readResult().options, "--conditions=first --max-old-space-size=256");
    assert.match(run("512", "--conditions=first"), /cache hit/);
    assert.equal(readResult().options, "--conditions=first --max-old-space-size=256");
    assert.match(run("512", "--conditions=second"), /cache miss/);
    assert.equal(readResult().options, "--conditions=second --max-old-space-size=512");
    run("512", "--conditions=second", ["--", "space separated", "--flag=value"]);
    assert.deepEqual(readResult().args, ["space separated", "--flag=value"]);
    const npm = spawnSync("npm", ["run", "build", "--", "--flag=value", "space separated"], {
      cwd: join(cwd, "packages/probe"),
      encoding: "utf8",
      env: { ...process.env, BUILD_NODE_HEAP_MB: "512" },
    });
    assert.equal(npm.status, 0, npm.stderr + npm.stdout);
    assert.deepEqual(readResult().args, ["--flag=value", "space separated"]);
    run(undefined, "--conditions=no-heap");
    assert.equal(readResult().options, "--conditions=no-heap");
    writeFileSync(join(cwd, "scripts/run-build.mjs"), `${LAUNCHER}\n`);
    assert.match(run(undefined, "--conditions=no-heap"), /cache miss/);
    const invalid = spawnSync(process.execPath, [join(cwd, "scripts/run-build.mjs")], {
      cwd,
      encoding: "utf8",
      env: { ...process.env, BUILD_NODE_HEAP_MB: "256 --conditions=unsafe" },
    });
    assert.notEqual(invalid.status, 0);
    assert.match(invalid.stderr, /must be a positive integer/);
    writeFileSync(join(cwd, "packages/probe/probe.cjs"), "process.exit(7);");
    const failure = spawnSync("pnpm", ["run", "build"], {
      cwd: join(cwd, "packages/probe"),
      encoding: "utf8",
      env: { ...process.env, BUILD_NODE_HEAP_MB: "256" },
    });
    assert.equal(failure.status, 7, failure.stderr + failure.stdout);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
