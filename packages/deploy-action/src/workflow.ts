import { Array, Match } from "effect";

export type WorkflowPackageManager = "npm" | "pnpm" | "bun";

export interface DeployWorkflowOptions {
  readonly packageManager: WorkflowPackageManager;
}

export const DEPLOY_WORKFLOW_PATH = ".github/workflows/reintersect.yml";

export const DEPLOY_ACTION_REF = "reintersect/deploy@v1";

const NODE_VERSION = 24;

const LOCKFILES = {
  npm: ["package-lock.json"],
  pnpm: ["pnpm-lock.yaml"],
  bun: ["bun.lock", "bun.lockb"],
} as const satisfies Record<WorkflowPackageManager, ReadonlyArray<string>>;

const githubExpression = (expression: string) => `\${{ ${expression} }}`;

const lockfileHash = (packageManager: WorkflowPackageManager) =>
  `hashFiles(${Array.join(
    Array.map(LOCKFILES[packageManager], (lockfile) => `'${lockfile}'`),
    ", ",
  )})`;

const SETUP_NODE = [
  "      - uses: actions/setup-node@v6",
  "        with:",
  `          node-version: ${NODE_VERSION}`,
];

const lockfileCache = (packageManager: WorkflowPackageManager) => {
  const cache = `${lockfileHash(packageManager)} != '' && '${packageManager}' || ''`;

  return `          cache: ${githubExpression(cache)}`;
};

interface InstallCommands {
  readonly locked: string;
  readonly unlocked: string;
}

const installSteps = (
  packageManager: WorkflowPackageManager,
  { locked, unlocked }: InstallCommands,
) => [
  `      - if: ${lockfileHash(packageManager)} != ''`,
  `        run: ${locked}`,
  `      - if: ${lockfileHash(packageManager)} == ''`,
  `        run: ${unlocked}`,
];

const setupSteps = (packageManager: WorkflowPackageManager) =>
  Match.value(packageManager).pipe(
    Match.when("npm", (name) => [
      ...SETUP_NODE,
      lockfileCache(name),
      ...installSteps(name, { locked: "npm ci", unlocked: "npm install" }),
    ]),
    Match.when("pnpm", (name) => [
      "      - uses: pnpm/action-setup@v4",
      ...SETUP_NODE,
      lockfileCache(name),
      ...installSteps(name, {
        locked: "pnpm install --frozen-lockfile",
        unlocked: "pnpm install --no-frozen-lockfile",
      }),
    ]),
    Match.when("bun", (name) => [
      ...SETUP_NODE,
      "      - uses: oven-sh/setup-bun@v2",
      ...installSteps(name, { locked: "bun install --frozen-lockfile", unlocked: "bun install" }),
    ]),
    Match.exhaustive,
  );

export const deployWorkflow = ({ packageManager }: DeployWorkflowOptions) =>
  Array.join(
    [
      "name: Reintersect",
      "",
      "on:",
      "  push:",
      "    branches: [main]",
      "  pull_request:",
      "  workflow_dispatch:",
      "",
      "permissions:",
      "  contents: read",
      "  id-token: write",
      "  pull-requests: write",
      "",
      "concurrency:",
      `  group: reintersect-${githubExpression("github.ref")}`,
      `  cancel-in-progress: ${githubExpression("github.event_name == 'pull_request'")}`,
      "",
      "jobs:",
      "  deploy:",
      "    runs-on: ubuntu-latest",
      "    steps:",
      "      - uses: actions/checkout@v6",
      ...setupSteps(packageManager),
      `      - uses: ${DEPLOY_ACTION_REF}`,
      "        with:",
      `          app-id: ${githubExpression("vars.REINTERSECT_APP_ID")}`,
      "",
    ],
    "\n",
  );
