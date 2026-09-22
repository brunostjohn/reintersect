import type { SetupDagNode } from "./codingSetupDag";
import type { WorkspaceConfiguration } from "./codingWorkspaceConfiguration";
import { Effect, HashMap } from "effect";
import { SANDBOX_IMAGE_MANIFEST } from "#services/codingSandboxImage";
import { repositoryToolchainRoot, shellQuote } from "./codingWorkspaceHelpers";
import {
  installSystemPackagesCommand,
  provisionToolCommand,
  START_DOCKER_COMMAND,
  setupVersionMatches,
} from "./codingWorkspaceProvisioning";
import {
  normalizeWorkspaceScripts,
  workspaceScriptResources,
} from "./codingWorkspaceScriptConfiguration";
import { CodingWorkspaceSetupError } from "./codingWorkspaceSetupTypes";

export { setupVersionMatches } from "./codingWorkspaceProvisioning";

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
  const tools = ["node", "npm", "bun", "pnpm", "yarn", "uv", "python"];
  const provisionIds = new Map(
    tools.filter((tool) => requestedVersions.has(tool)).map((tool) => [tool, `provision:${tool}`]),
  );
  const provisionDependencies: Readonly<Record<string, ReadonlyArray<string>>> = {
    node: [],
    npm: ["node"],
    bun: ["node", "npm"],
    pnpm: ["node", "npm"],
    yarn: ["node", "npm"],
    uv: [],
    python: ["uv"],
  };
  const toolReadyIds = (tool: string) =>
    [tool, ...(provisionDependencies[tool] ?? [])].flatMap((dependency) => {
      const id = provisionIds.get(dependency);
      return id === undefined ? [] : [id];
    });
  const provisions = tools.flatMap((tool) => {
    const version = requestedVersions.get(tool);
    const command =
      version === undefined ? undefined : provisionToolCommand({ root, tool, version });

    return command === undefined
      ? []
      : [
          {
            id: `provision:${tool}`,
            dependencies: provisionDependencies[tool].flatMap((dependency) => {
              const id = provisionIds.get(dependency);
              return id === undefined ? [] : [id];
            }),
            run: Effect.asVoid(run("provision tool", command)),
          },
        ];
  });
  const { images } = workspaceScriptResources(configuration);
  const packages = configuration.toolchain?.system_packages ?? [];
  const systemPackages = {
    id: "system-packages",
    dependencies: [],
    run:
      packages.length === 0
        ? Effect.void
        : Effect.asVoid(run("install system packages", installSystemPackagesCommand(packages))),
  };
  const docker = {
    id: "docker-daemon",
    dependencies: [],
    run:
      images.length === 0 ? Effect.void : Effect.asVoid(run("start Docker", START_DOCKER_COMMAND)),
  };
  const pulls = images.map((image, index) => ({
    id: `docker-pull:${index}`,
    dependencies: [docker.id],
    resource: "docker-pull" as const,
    run: Effect.asVoid(run("pull Docker image", `docker pull -- ${shellQuote(image)}`)),
  }));
  const imageIds = HashMap.fromIterable(
    images.map((image, index) => [image, pulls[index].id] as const),
  );
  const scriptPhase = (phase: "toolchain" | "workspace", prerequisites: ReadonlyArray<string>) => {
    const entries = normalizeWorkspaceScripts(
      phase === "toolchain"
        ? (configuration.toolchain?.setup ?? [])
        : (configuration.workspace?.init ?? []),
    );
    const entryId = (index: number) => `script:${phase}:${index}`;
    const named = HashMap.fromIterable(
      entries.flatMap((entry, index) =>
        entry.id === undefined ? [] : [[entry.id, entryId(index)] as const],
      ),
    );
    const nodes = entries.flatMap((entry, index) => {
      const ordered =
        entry.after === undefined
          ? entries.slice(0, index).map((_, previous) => entryId(previous))
          : entry.after.map((id) => HashMap.unsafeGet(named, id));
      const requiredTools =
        entry.requires === undefined ? requestedTools : (entry.requires.tools ?? []);
      const defaultImages = phase === "workspace" ? images : [];
      const requiredImages =
        entry.requires === undefined ? defaultImages : (entry.requires.images ?? []);
      const dependencies = [
        ...new Set([
          ...prerequisites,
          ...ordered,
          ...requiredTools.flatMap(toolReadyIds),
          ...requiredImages.map((image) => HashMap.unsafeGet(imageIds, image)),
        ]),
      ];
      const commands = entry.commands.map((command, member) => ({
        id: `${entryId(index)}:${member}`,
        dependencies,
        run: Effect.asVoid(
          run(phase === "toolchain" ? "run toolchain setup" : "initialize workspace", command),
        ),
      }));
      return [
        ...commands,
        { id: entryId(index), dependencies: commands.map(({ id }) => id), run: Effect.void },
      ];
    });
    return { nodes, completions: entries.map((_, index) => entryId(index)) };
  };
  const setup = scriptPhase("toolchain", [systemPackages.id]);
  const restored = {
    id: "cache-restore",
    dependencies: setup.completions,
    run: restoreCache,
  };
  const initialize = scriptPhase("workspace", [
    systemPackages.id,
    ...setup.completions,
    restored.id,
  ]);
  const initialized = [
    ...provisions.map(({ id }) => id),
    systemPackages.id,
    ...setup.completions,
    restored.id,
    docker.id,
    ...pulls.map(({ id }) => id),
    ...initialize.completions,
  ];
  const validate = requestedTools.flatMap((tool) => {
    const expected = explicitVersions[tool] ?? requestedVersions.get(tool);
    if (expected === undefined && Object.hasOwn(SANDBOX_IMAGE_MANIFEST.tools, tool)) return [];

    return [
      {
        id: `validate:${tool}`,
        dependencies: initialized,
        run: Effect.gen(function* () {
          if (!tools.includes(tool)) {
            return yield* new CodingWorkspaceSetupError({
              operation: "validate tools",
              message: `This coding environment doesn't provide the tool ${tool}.`,
            });
          }
          const output = yield* run(
            "validate tools",
            `command -v ${shellQuote(tool)} >/dev/null && ${tool} --version`,
          );

          if (expected !== undefined && !setupVersionMatches(output.output, expected)) {
            return yield* new CodingWorkspaceSetupError({
              operation: "validate native pins",
              message: `This coding environment doesn't provide ${tool} version ${expected}.`,
            });
          }
        }),
      },
    ];
  });

  return [
    ...provisions,
    systemPackages,
    docker,
    ...setup.nodes,
    ...pulls,
    restored,
    ...initialize.nodes,
    ...validate,
  ] satisfies ReadonlyArray<SetupDagNode<E | CodingWorkspaceSetupError, R>>;
};
