import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../../", import.meta.url);
const workflow = await readFile(new URL(".github/workflows/pr.yml", root), "utf8");
const packageJson = JSON.parse(await readFile(new URL("package.json", root), "utf8"));
const cancellationJobs = [
  ["cancel-on-lint-failure", "lint"],
  ["cancel-on-typecheck-failure", "typechecks"],
  ["cancel-on-copy-audit-failure", "copy-audit"],
];

const jobBlock = (name) => {
  const lines = workflow.split("\n");
  const start = lines.indexOf(`  ${name}:`);
  assert.notEqual(start, -1, `Missing PR workflow job: ${name}`);

  const end = lines.findIndex(
    (line, index) => index > start && /^ {2}[a-z][\w-]*:\s*$/u.test(line),
  );
  return lines.slice(start, end === -1 ? lines.length : end).join("\n");
};

test("the root contract suite runs this workflow contract", () => {
  assert.ok(
    packageJson.scripts["test:contracts"].includes(
      ".github/scripts/cancel-on-cheap-failure.test.mjs",
    ),
  );
});

test("each cancellation job is limited to its corresponding failed cheap check", () => {
  for (const [jobName, checkName] of cancellationJobs) {
    const job = jobBlock(jobName);
    const condition = job.match(/^ {4}if: (.*)$/mu)?.[1];

    assert.match(job, new RegExp(`^    needs: ${checkName}$`, "mu"));
    assert.ok(condition.includes(`failure() && needs.${checkName}.result == 'failure'`));
    assert.ok(
      condition.includes("github.event.pull_request.head.repo.full_name == github.repository"),
    );
    assert.doesNotMatch(condition, /optimize_ci\.outputs\.skip/u);
  }
});

test("cancellation uses only an actions write token for the current run", () => {
  for (const [jobName] of cancellationJobs) {
    const job = jobBlock(jobName);

    assert.match(job, /^ {4}permissions:\n {6}actions: write$/mu);
    assert.match(job, /run: gh run cancel "\$GITHUB_RUN_ID" --repo "\$GITHUB_REPOSITORY"/u);
    assert.match(job, /GH_TOKEN: \$\{\{ github\.token \}\}/u);
    assert.doesNotMatch(job, /actions\/checkout|pnpm install/u);
  }
});
