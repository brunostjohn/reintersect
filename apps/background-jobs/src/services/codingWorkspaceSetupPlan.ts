import type { SetupDagNode } from "./codingSetupDag";
import type { WorkspaceConfiguration } from "./codingWorkspaceConfiguration";
import { Effect } from "effect";
import { repositoryToolchainRoot, shellQuote } from "./codingWorkspaceHelpers";
import { CodingWorkspaceSetupError } from "./codingWorkspaceSetupTypes";

export const setupVersionMatches = (actual: string, expected: string) => {
  const normalize = (version: string) =>
    version
      .trim()
      .replace(/^(?:Python\s+|v)/i, "")
      .split(/\s+/)[0];
  const normalizedActual = normalize(actual);
  const normalizedExpected = normalize(expected);

  return (
    normalizedActual === normalizedExpected ||
    normalizedActual.startsWith(`${normalizedExpected}.`) ||
    normalizedExpected.startsWith(`${normalizedActual}.`)
  );
};

interface ProvisionCommandOptions {
  readonly root: string;
  readonly tool: string;
  readonly version: string;
}

const provisionCommand = ({ root, tool, version }: ProvisionCommandOptions) => {
  const manager = shellQuote(tool);
  const expected = shellQuote(version);
  const alreadyAvailable = `command -v ${manager} >/dev/null 2>&1 && ${manager} --version 2>/dev/null | sed 's/^v//' | grep -Fxq ${expected}`;
  const installations: Readonly<Record<string, string>> = {
    bun: `npm install --global --prefix ${shellQuote(root)} ${shellQuote(`bun@${version}`)}`,
    node: `npm install --global --prefix ${shellQuote(root)} ${shellQuote(`node@${version}`)}`,
    npm: `npm install --global --prefix ${shellQuote(root)} ${shellQuote(`npm@${version}`)}`,
    pnpm: `npm install --global --prefix ${shellQuote(root)} ${shellQuote(`pnpm@${version}`)}`,
    python: `uv python install --default --force --install-dir ${shellQuote(`${root}/python`)} ${shellQuote(version)}`,
    uv: `curl -LsSf ${shellQuote(`https://astral.sh/uv/${version}/install.sh`)} | env UV_INSTALL_DIR=${shellQuote(`${root}/bin`)} sh`,
    yarn: `npm install --global --prefix ${shellQuote(root)} ${shellQuote(`@yarnpkg/cli-dist@${version}`)}`,
  };
  const installation = installations[tool];

  return installation === undefined
    ? undefined
    : `if ${alreadyAvailable}; then exit 0; fi; mkdir -p -- ${shellQuote(`${root}/bin`)}; ${installation}`;
};

interface BuildWorkspaceSetupDagOptions<E, R> {
  readonly configuration: WorkspaceConfiguration;
  readonly repositoryId: string;
  readonly requestedTools: ReadonlyArray<string>;
  readonly requestedVersions: ReadonlyMap<string, string>;
  readonly restoreCache: Effect.Effect<void, E, R>;
  readonly run: (
    operation: string,
    command: string,
  ) => Effect.Effect<{ readonly output: string }, E, R>;
}

export const buildWorkspaceSetupDag = <E, R>({
  configuration,
  repositoryId,
  requestedTools,
  requestedVersions,
  restoreCache,
  run,
}: BuildWorkspaceSetupDagOptions<E, R>) => {
  const root = repositoryToolchainRoot(repositoryId);
  const explicitVersions: Readonly<Record<string, string>> =
    configuration.toolchain?.versions ?? {};
  const provisionLanes = [
    ["node", "npm", "bun", "pnpm", "yarn"],
    ["uv", "python"],
  ];
  const provisions = provisionLanes.flatMap((tools) => {
    const commands = tools.flatMap((tool) => {
      const version = requestedVersions.get(tool);
      const command = version === undefined ? undefined : provisionCommand({ root, tool, version });

      return command === undefined ? [] : [{ tool, command }];
    });

    return commands.map(({ tool, command }, index) => ({
      id: `provision:${tool}`,
      dependencies: index === 0 ? [] : [`provision:${commands[index - 1].tool}`],
      run: Effect.asVoid(run("provision tool", command)),
    }));
  });
  const packages = configuration.toolchain?.system_packages ?? [];
  const systemPackages = {
    id: "system-packages",
    dependencies: provisions.map(({ id }) => id),
    run:
      packages.length === 0
        ? Effect.void
        : Effect.asVoid(
            run(
              "install system packages",
              `sudo apt-get update && sudo apt-get install -y --no-install-recommends ${packages.map(shellQuote).join(" ")}`,
            ),
          ),
  };
  const setup = (configuration.toolchain?.setup ?? []).map((command, index) => ({
    id: `toolchain-setup:${index}`,
    dependencies: index === 0 ? [systemPackages.id] : [`toolchain-setup:${index - 1}`],
    run: Effect.asVoid(run("run toolchain setup", command)),
  }));
  const prepared = [setup.at(-1)?.id ?? systemPackages.id];
  const images = configuration.docker?.images ?? [];
  const docker = {
    id: "docker-daemon",
    dependencies: prepared,
    run:
      images.length === 0
        ? Effect.void
        : Effect.asVoid(
            run(
              "start Docker",
              [
                "if ! command -v docker >/dev/null 2>&1; then",
                "sudo apt-get update",
                "sudo env DEBIAN_FRONTEND=noninteractive apt-get install -y docker.io",
                "fi",
                "if ! sudo docker info >/dev/null 2>&1; then",
                "sudo sh -c 'nohup dockerd >/tmp/reintersect-dockerd.log 2>&1 &'",
                "for attempt in $(seq 1 30); do",
                "sudo docker info >/dev/null 2>&1 && break",
                "sleep 1",
                "done",
                "fi",
                "sudo docker info >/dev/null",
              ].join("\n"),
            ),
          ),
  };
  const pulls = images.map((image, index) => ({
    id: `docker-pull:${index}`,
    dependencies: [docker.id],
    run: Effect.asVoid(run("pull Docker image", `sudo docker pull -- ${shellQuote(image)}`)),
  }));
  const restored = ["cache-restore", ...pulls.map(({ id }) => id), docker.id];
  const initialize = (configuration.workspace?.init ?? []).map((command, index) => ({
    id: `workspace-init:${index}`,
    dependencies: index === 0 ? restored : [`workspace-init:${index - 1}`],
    run: Effect.asVoid(run("initialize workspace", command)),
  }));
  const initialized =
    initialize.length === 0 ? restored : [`workspace-init:${initialize.length - 1}`];
  const validate = requestedTools.map((tool) => ({
    id: `validate:${tool}`,
    dependencies: initialized,
    run: Effect.gen(function* () {
      if (!provisionLanes.some((tools) => tools.includes(tool))) {
        return yield* new CodingWorkspaceSetupError({
          operation: "validate tools",
          message: `This coding environment doesn't provide the tool ${tool}.`,
        });
      }
      const output = yield* run(
        "validate tools",
        `command -v ${shellQuote(tool)} >/dev/null && ${tool} --version`,
      );
      const expected = explicitVersions[tool] ?? requestedVersions.get(tool);

      if (expected !== undefined && !setupVersionMatches(output.output, expected)) {
        return yield* new CodingWorkspaceSetupError({
          operation: "validate native pins",
          message: `This coding environment doesn't provide ${tool} version ${expected}.`,
        });
      }
    }),
  }));

  return [
    ...provisions,
    systemPackages,
    ...setup,
    { id: "cache-restore", dependencies: prepared, run: restoreCache },
    docker,
    ...pulls,
    ...initialize,
    ...validate,
  ] satisfies ReadonlyArray<SetupDagNode<E | CodingWorkspaceSetupError, R>>;
};
