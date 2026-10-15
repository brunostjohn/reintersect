import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const WORKFLOW = readFileSync(
  new URL("../.github/workflows/mobile-pr.yml", import.meta.url),
  "utf8",
);
const BASE = `\${{ github.event.pull_request.base.ref == 'main' && 'main' || 'dev' }}`;

test("mobile checks detect the whole stack after Graphite optimization", () => {
  const [trigger] = WORKFLOW.split("jobs:");
  assert.doesNotMatch(trigger, /\bpaths(?:-ignore)?:/);
  assert.match(trigger, /converted_to_draft/);
  assert.match(trigger, /cancel-in-progress: true/);
  assert.match(WORKFLOW, /uses: withgraphite\/graphite-ci-action@main/);
  assert.match(
    WORKFLOW,
    /needs: optimize_ci\n {4}if: \$\{\{ needs.optimize_ci.outputs.skip == 'false' && !github.event.pull_request.draft \}\}/,
  );
  assert.match(WORKFLOW, /token: ""/);
  assert.ok(WORKFLOW.includes(`BASE_REF: ${BASE}`));
  assert.match(WORKFLOW, /base: \$\{\{ steps.baseline.outputs.sha \}\}/);
  assert.equal(WORKFLOW.match(/ref: \$\{\{ github.event.pull_request.head.sha \}\}/g)?.length, 2);
  assert.equal(WORKFLOW.match(/fetch-depth: 0/g)?.length, 2);
  assert.match(
    WORKFLOW,
    /needs: mobile-changes\n {4}if: needs.mobile-changes.outputs.mobile == 'true'/,
  );
});

test("native comparison uses the trunk merge base and retains all variant and export checks", () => {
  assert.match(WORKFLOW, /BASE_SHA: \$\{\{ needs.mobile-changes.outputs.base-sha \}\}/);
  assert.ok(WORKFLOW.includes('base_sha="$(git merge-base "origin/$BASE_REF" HEAD)"'));
  assert.ok(
    WORKFLOW.includes(
      'git checkout --quiet "$BASE_SHA"\n          fingerprint base\n          git checkout --quiet "$head_sha"\n          fingerprint head',
    ),
  );
  assert.match(WORKFLOW, /for variant in local staging production;/);
  assert.match(WORKFLOW, /pnpm install --frozen-lockfile/);
  assert.match(WORKFLOW, /pnpm exec expo export --platform ios/);
  assert.match(WORKFLOW, /needs: fingerprint\n {4}if: needs.fingerprint.outputs.changed == 'true'/);
  assert.match(WORKFLOW, /uses: .\/\.github\/workflows\/eas-build.yml/);
});

test("mobile PRs restore the shared pnpm cache without saving it", () => {
  assert.match(WORKFLOW, /uses: actions\/cache\/restore@v5/);
  assert.doesNotMatch(WORKFLOW, /uses: actions\/cache(?:\/save)?@/);
  assert.match(WORKFLOW, /hashFiles\('pnpm-lock.yaml'\)/);
  assert.match(WORKFLOW, /pnpm install --frozen-lockfile/);
});
