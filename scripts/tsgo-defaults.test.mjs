import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const require = createRequire(import.meta.url);
const entrypoint = join(
  dirname(require.resolve("@reintersect/typescript-config/package.json")),
  "tsgo",
);
const source = readFileSync(entrypoint, "utf8")
  .replace(/^#!.*\n/, "")
  .replace(/^import .*;\n/gm, "")
  .replace("import.meta.dirname", JSON.stringify(dirname(entrypoint)));

const launch = (args, result = { status: 0, signal: null }) => {
  const calls = [];
  const exits = [];
  const signals = [];
  runInNewContext(source, {
    getExePath: () => "/native/tsc",
    spawnSync: (...values) => {
      calls.push(values);
      return result;
    },
    console,
    process: {
      cwd: () => "/workspace",
      chdir: () => {},
      argv: [process.execPath, entrypoint, ...args],
      env: {},
      platform: process.platform,
      arch: process.arch,
      pid: process.pid,
      exit: (status) => exits.push(status),
      kill: (pid, signal) => signals.push([pid, signal]),
    },
  });
  return { args: Array.from(calls[0][1]), exits, signals };
};

test("direct and Svelte compiler calls default to one checker without dropping arguments", () => {
  const direct = ["--noEmit", "--pretty", "false"];
  const svelte = [
    "-p",
    "/tmp/svelte overlay/tsconfig.json",
    "--pretty",
    "true",
    "--noErrorTruncation",
    "--listFiles",
  ];
  assert.deepEqual(launch(direct).args, [...direct, "--checkers", "1"]);
  assert.deepEqual(launch(svelte).args, [...svelte, "--checkers", "1"]);
});

test("explicit checker counts remain available for controlled measurements", () => {
  const args = ["--noEmit", "--checkers", "4"];
  assert.deepEqual(launch(args).args, args);
});

test("editor LSP arguments omit CLI-only checker flags", () => {
  const args = ["--lsp", "-stdio"];
  assert.deepEqual(launch(args).args, args);
});

test("compiler failures and termination signals remain failures", () => {
  assert.deepEqual(launch([], { status: 2, signal: null }).exits, [2]);
  const killed = launch([], { status: null, signal: "SIGKILL" });
  assert.deepEqual(killed.signals, [[process.pid, "SIGKILL"]]);
  assert.deepEqual(killed.exits, []);
});
