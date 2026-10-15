import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

const WORKFLOW = readFileSync(new URL("../.github/workflows/pr.yml", import.meta.url), "utf8");
const JOBS = [
  ["merge-e2e-reports", "dashboard", "blob-report-*", "all-blob-reports", "e2e"],
  [
    "merge-shared-e2e-reports",
    "shared",
    "shared-blob-report-*",
    "all-shared-blob-reports",
    "shared-e2e",
  ],
];

const jobBlock = (name) => {
  const lines = WORKFLOW.split("\n");
  const start = lines.indexOf(`  ${name}:`);
  assert.notEqual(start, -1, `Missing PR workflow job: ${name}`);

  const end = lines.findIndex((line, index) => index > start && /^ {2}[a-z][\w-]*:\s*$/.test(line));
  return lines.slice(start, end === -1 ? lines.length : end).join("\n");
};

const stepBlock = (job, name) => {
  const marker = `      - name: ${name}`;
  const start = job.indexOf(marker);
  assert.notEqual(start, -1, `Missing workflow step: ${name}`);

  const end = job.indexOf("\n      - ", start + marker.length);
  return job.slice(start, end === -1 ? undefined : end);
};

test("dashboard and shared report merges use catalog Playwright and keep report semantics", () => {
  for (const [name, app, artifactPattern, artifactPath, commentTag] of JOBS) {
    const job = jobBlock(name);
    assert.doesNotMatch(job, /\bpnpm install\b|actions\/cache\/restore|pnpm store path/);

    const version = stepBlock(job, "Read pinned Playwright version 📌");
    assert.ok(version.includes("pnpm-workspace.yaml"));
    assert.match(version, /version="\$\(sed -nE .*@playwright.*test/);
    assert.ok(version.includes('test -n "$version"'));
    assert.ok(version.includes('echo "PLAYWRIGHT_VERSION=$version" >> "$GITHUB_ENV"'));

    const download = stepBlock(job, "Download blob reports from GitHub Actions Artifacts 📥");
    assert.ok(download.includes(`pattern: ${artifactPattern}`));
    assert.ok(download.includes(`path: ${artifactPath}`));
    assert.ok(download.includes("merge-multiple: true"));

    const merge = stepBlock(job, "Merge into JSON Report 📊");
    assert.ok(
      merge.includes(
        'run: PLAYWRIGHT_JSON_OUTPUT_NAME=e2e-report.json pnpm dlx "playwright@$PLAYWRIGHT_VERSION" merge-reports --reporter json ../../' +
          artifactPath,
      ),
    );
    assert.ok(merge.includes(`working-directory: apps/${app}`));
    assert.doesNotMatch(merge, /continue-on-error: true|\|\| true/);

    const summary = stepBlock(job, "Generate report summary 📝");
    assert.match(summary, /if: always\(\)/);
    assert.ok(summary.includes(`report-file: apps/${app}/e2e-report.json`));
    assert.ok(summary.includes("create-comment: false"));

    const comment = stepBlock(job, "Create comment on PR 🔔");
    assert.match(comment, /if: always\(\)/);
    assert.ok(comment.includes(`comment-tag: ${commentTag}`));
    assert.ok(comment.includes("steps.playwright-report-summary.outputs.summary"));
  }
});

test("catalog extraction follows version changes and rejects a missing pin", () => {
  const directory = mkdtempSync(join(tmpdir(), "report-merge-catalog-"));
  const output = join(directory, "github-env");
  const step = stepBlock(jobBlock("merge-e2e-reports"), "Read pinned Playwright version 📌");
  const command = step.split("        run: |\n")[1].replace(/^ {10}/gm, "");
  const options = { cwd: directory, env: { ...process.env, GITHUB_ENV: output } };

  try {
    writeFileSync(
      join(directory, "pnpm-workspace.yaml"),
      "catalog:\n  '@playwright/test': 9.8.7\n",
    );
    execFileSync("bash", ["-e", "-c", command], options);
    assert.equal(readFileSync(output, "utf8"), "PLAYWRIGHT_VERSION=9.8.7\n");
    writeFileSync(join(directory, "pnpm-workspace.yaml"), "catalog: {}\n");
    assert.throws(() => execFileSync("bash", ["-e", "-c", command], options));
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
