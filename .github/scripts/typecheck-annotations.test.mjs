import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";

const script = readFileSync(new URL("./annotate-typechecks.sh", import.meta.url), "utf8");
const formats = [...script.matchAll(/-efm='([^']+)'/gu)].map(([, format]) => `-efm=${format}`);

for (const [severity, expected, status] of [
  ["suggestion", "INFO", 0],
  ["warning", "WARNING", 0],
  ["error", "ERROR", 1],
]) {
  test(`Reviewdog preserves ${severity} severity and failure status`, () => {
    const result = spawnSync(
      "reviewdog",
      [
        ...formats,
        "-reporter=rdjson",
        "-filter-mode=nofilter",
        "-fail-level=error",
        "-diff=git diff",
      ],
      {
        input: `apps/backend/src/routes/model.ts(102,1): ${severity} TS2322: example\n`,
        encoding: "utf8",
      },
    );
    assert.equal(result.error, undefined);
    assert.equal(result.status, status, result.stderr);
    const { diagnostics } = JSON.parse(result.stdout);
    assert.equal(diagnostics.length, 1);
    assert.equal(diagnostics[0].severity, expected);
  });
}
