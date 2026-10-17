import { Array, Option } from "effect";

export type WorkspacePackageManager = "npm" | "pnpm" | "bun" | "yarn";

export const WORKSPACE_CONFIGURATION_PATH = "reintersect.toml";

export const WORKSPACE_PACKAGE_MANAGERS = [
  "npm",
  "pnpm",
  "bun",
  "yarn",
] as const satisfies ReadonlyArray<WorkspacePackageManager>;

export const WORKSPACE_LOCKFILES = [
  { lockfile: "pnpm-lock.yaml", packageManager: "pnpm" },
  { lockfile: "bun.lock", packageManager: "bun" },
  { lockfile: "bun.lockb", packageManager: "bun" },
  { lockfile: "yarn.lock", packageManager: "yarn" },
  { lockfile: "package-lock.json", packageManager: "npm" },
] as const satisfies ReadonlyArray<{
  readonly lockfile: string;
  readonly packageManager: WorkspacePackageManager;
}>;

interface WorkspaceCache {
  readonly name: string;
  readonly path: string;
  readonly keyFile: string;
}

interface WorkspaceInstall {
  readonly tools: ReadonlyArray<string>;
  readonly setup: ReadonlyArray<string>;
  readonly install: string;
  readonly cache: Option.Option<WorkspaceCache>;
  readonly unpinnedVersion: Option.Option<string>;
}

export interface WorkspaceConfigurationOptions {
  readonly packageManager: WorkspacePackageManager;
  readonly packageManagerPinned: boolean;
}

export const WORKSPACE_YARN_CLASSIC_VERSION = "1.22.22";

const PNPM_STORE = ".pnpm-store";

const INSTALLS: Readonly<Record<WorkspacePackageManager, WorkspaceInstall>> = {
  npm: {
    tools: ["node"],
    setup: [],
    install: "npm ci",
    cache: Option.none(),
    unpinnedVersion: Option.none(),
  },
  pnpm: {
    tools: ["node", "pnpm"],
    setup: [
      `pnpm config set --location=global store-dir ${PNPM_STORE}`,
      `mkdir -p ${PNPM_STORE} && echo '*' > ${PNPM_STORE}/.gitignore`,
    ],
    install: "pnpm install --frozen-lockfile",
    cache: Option.some({ name: "pnpm-store", path: PNPM_STORE, keyFile: "pnpm-lock.yaml" }),
    unpinnedVersion: Option.none(),
  },
  bun: {
    tools: ["node", "bun"],
    setup: [],
    install: "bun install --frozen-lockfile",
    cache: Option.none(),
    unpinnedVersion: Option.none(),
  },
  yarn: {
    tools: ["node", "yarn"],
    setup: [],
    install: "yarn install --frozen-lockfile",
    cache: Option.none(),
    unpinnedVersion: Option.some(WORKSPACE_YARN_CLASSIC_VERSION),
  },
};

const tomlString = (value: string) => JSON.stringify(value);

const tomlArray = (values: ReadonlyArray<string>) =>
  `[${Array.join(Array.map(values, tomlString), ", ")}]`;

const tomlLines = (values: ReadonlyArray<string>) =>
  `[\n${Array.join(
    Array.map(values, (value) => `  ${value},`),
    "\n",
  )}\n]`;

const toolchainSection = ({ tools, setup }: WorkspaceInstall) =>
  Array.join(
    [
      "[toolchain]",
      `tools = ${tomlArray(tools)}`,
      ...(setup.length === 0 ? [] : [`setup = ${tomlLines(Array.map(setup, tomlString))}`]),
    ],
    "\n",
  );

const versionsSection = (packageManager: WorkspacePackageManager, version: string) =>
  `[toolchain.versions]\n${packageManager} = ${tomlString(version)}`;

const workspaceSection = ({ tools, install }: WorkspaceInstall) =>
  `[workspace]\ninit = ${tomlLines([
    `{ command = ${tomlString(install)}, requires = { tools = ${tomlArray(tools)} } }`,
  ])}`;

const cacheSection = ({ name, path, keyFile }: WorkspaceCache) =>
  Array.join(
    [
      "[[cache]]",
      `name = ${tomlString(name)}`,
      `paths = ${tomlArray([path])}`,
      `key_files = ${tomlArray([keyFile])}`,
    ],
    "\n",
  );

export const workspaceConfiguration = ({
  packageManager,
  packageManagerPinned,
}: WorkspaceConfigurationOptions) => {
  const install = INSTALLS[packageManager];
  const version = Option.filter(install.unpinnedVersion, () => !packageManagerPinned);
  const sections = [
    "version = 1",
    toolchainSection(install),
    ...Option.toArray(Option.map(version, (pinned) => versionsSection(packageManager, pinned))),
    workspaceSection(install),
    ...Option.toArray(Option.map(install.cache, cacheSection)),
  ];

  return `${Array.join(sections, "\n\n")}\n`;
};
