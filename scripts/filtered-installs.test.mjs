import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const workflowPath = new URL("../.github/workflows/pr.yml", import.meta.url);
const targets = [
  [
    "rsvp-mail-worker",
    "@reintersect/rsvp-mail-worker",
    [
      "pnpm --filter @reintersect/rsvp-mail-worker test:ci",
      "pnpm --filter @reintersect/rsvp-mail-worker typecheck:ci",
      "wrangler deploy --env staging --dry-run --outdir dist",
      "wrangler deploy --env production --dry-run --outdir dist",
    ],
  ],
  ["copy-audit", "@reintersect/copy", ["pnpm lint:copy"]],
  [
    "meilisearch-impact",
    "@reintersect/effect",
    [
      "bun test --cwd .github/scripts meilisearch-impact.test.mjs",
      "bun test packages/effect/src/types/meilisearch.manifest.test.ts",
      "meilisearch-impact.mjs check-pr",
    ],
  ],
];

const jobSection = (workflow, jobId) => {
  const start = workflow.indexOf(`\n  ${jobId}:\n`);
  assert.notEqual(start, -1, `Missing ${jobId} job.`);
  const next = workflow.slice(start + 1).search(/\n {2}[a-z][a-z0-9-]+:\n/u);
  return next === -1 ? workflow.slice(start) : workflow.slice(start, start + 1 + next);
};

test("filtered installs stay frozen, keep scripts enabled, and retain job commands", async () => {
  const workflow = await readFile(workflowPath, "utf8");

  for (const [jobId, packageName, commands] of targets) {
    const job = jobSection(workflow, jobId);
    const install = job.match(/^[ \t]*run: (pnpm install\b[^\n]*)$/mu)?.[1];
    assert.ok(install, `Missing pnpm install in ${jobId}.`);
    assert.match(install, new RegExp(`--filter ${packageName.replace("/", "\\/")}\\.\\.`));
    assert.match(install, /--frozen-lockfile/u);
    assert.doesNotMatch(install, /--ignore-scripts/u);
    for (const command of commands) assert.ok(job.includes(command), command);
  }
});
