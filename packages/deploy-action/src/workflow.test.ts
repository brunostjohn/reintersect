import { describe, expect, it } from "vitest";
import { DEPLOY_ACTION_REF, deployWorkflow } from "./workflow";

describe("deployWorkflow", () => {
  it.each([
    ["npm", "hashFiles('package-lock.json')", "npm ci", "npm install"],
    [
      "pnpm",
      "hashFiles('pnpm-lock.yaml')",
      "pnpm install --frozen-lockfile",
      "pnpm install --no-frozen-lockfile",
    ],
    ["bun", "hashFiles('bun.lock', 'bun.lockb')", "bun install --frozen-lockfile", "bun install"],
  ] as const)(
    "installs with %s from the lockfile when there is one, before the deploy step",
    (packageManager, lockfile, locked, unlocked) => {
      const workflow = deployWorkflow({ packageManager });
      const lines = workflow.split("\n");
      const deployStep = lines.indexOf(`      - uses: ${DEPLOY_ACTION_REF}`);

      expect(workflow).toContain(`      - if: ${lockfile} != ''\n        run: ${locked}\n`);
      expect(workflow).toContain(`      - if: ${lockfile} == ''\n        run: ${unlocked}\n`);
      expect(lines.indexOf(`        run: ${locked}`)).toBeLessThan(deployStep);
      expect(lines.indexOf(`        run: ${unlocked}`)).toBeLessThan(deployStep);
    },
  );

  it.each([
    ["npm", "hashFiles('package-lock.json')"],
    ["pnpm", "hashFiles('pnpm-lock.yaml')"],
  ] as const)("caches %s only when a lockfile exists", (packageManager, lockfile) => {
    expect(deployWorkflow({ packageManager })).toContain(
      `          cache: \${{ ${lockfile} != '' && '${packageManager}' || '' }}\n`,
    );
  });

  it("leaves setup-node without a cache for bun", () => {
    expect(deployWorkflow({ packageManager: "bun" })).not.toContain("cache:");
  });

  it("grants the OIDC and comment permissions and runs on the production events", () => {
    const workflow = deployWorkflow({ packageManager: "npm" });

    expect(workflow).toContain("  id-token: write\n");
    expect(workflow).toContain("  pull-requests: write\n");
    expect(workflow).toContain(
      "  push:\n    branches: [main]\n  pull_request:\n  workflow_dispatch:\n",
    );
    expect(workflow).toMatch(/^ {10}app-id: \$\{\{ vars\.REINTERSECT_APP_ID \}\}$/mu);
  });
});
