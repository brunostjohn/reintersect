import { describe, expect, it } from "@effect/vitest";
import {
  WORKSPACE_PACKAGE_MANAGERS,
  WORKSPACE_YARN_CLASSIC_VERSION,
  type WorkspacePackageManager,
  workspaceConfiguration,
} from "create-reintersect/workspaceConfiguration";
import { Array, Effect } from "effect";
import { SANDBOX_IMAGE_MANIFEST } from "#services/codingSandboxImage";
import { decodeWorkspaceConfiguration } from "#services/codingWorkspaceConfiguration";
import {
  normalizeWorkspaceScripts,
  workspaceScriptResources,
} from "#services/codingWorkspaceScriptConfiguration";
import { buildWorkspaceSetupDag } from "#services/codingWorkspaceSetupPlan";

const NATIVE_PINS: Readonly<Record<WorkspacePackageManager, string>> = {
  npm: "11.6.0",
  pnpm: "11.15.1",
  bun: "1.4.0",
  yarn: "4.5.0",
};

const PINNINGS = Array.flatMap(WORKSPACE_PACKAGE_MANAGERS, (packageManager) => [
  { packageManager, packageManagerPinned: true },
  { packageManager, packageManagerPinned: false },
]);

describe("create-reintersect's reintersect.toml", () => {
  it.effect.each(PINNINGS)(
    "decodes the $packageManager configuration (pinned: $packageManagerPinned) with the worker's own schema",
    (options) =>
      Effect.gen(function* () {
        const configuration = yield* decodeWorkspaceConfiguration(workspaceConfiguration(options));
        const init = normalizeWorkspaceScripts(configuration.workspace?.init ?? []);
        const unpinnedYarn = options.packageManager === "yarn" && !options.packageManagerPinned;

        expect(configuration.version).toBe(1);
        expect(configuration.toolchain?.versions).toEqual(
          unpinnedYarn ? { yarn: WORKSPACE_YARN_CLASSIC_VERSION } : undefined,
        );
        expect(workspaceScriptResources(configuration).tools).toContain("node");
        expect(init).toHaveLength(1);
        expect(init[0]?.commands[0]).toMatch(new RegExp(`^${options.packageManager} `, "u"));
      }),
  );

  it.effect.each(PINNINGS)(
    "gives the sandbox every tool the $packageManager configuration (pinned: $packageManagerPinned) needs",
    ({ packageManager, packageManagerPinned }) =>
      Effect.gen(function* () {
        const configuration = yield* decodeWorkspaceConfiguration(
          workspaceConfiguration({ packageManager, packageManagerPinned }),
        );
        const pins = packageManagerPinned
          ? [[packageManager, NATIVE_PINS[packageManager]] as const]
          : [];
        const explicitVersions: Readonly<Record<string, string>> =
          configuration.toolchain?.versions ?? {};
        const requestedTools = Array.dedupe([
          ...workspaceScriptResources(configuration).tools,
          ...Array.map(pins, ([tool]) => tool),
        ]);
        const provisioned = Array.map(
          buildWorkspaceSetupDag({
            configuration,
            repositoryId: "repository",
            requestedTools,
            requestedVersions: new Map([...Object.entries(explicitVersions), ...pins]),
            restoreCache: Effect.void,
            run: () => Effect.succeed({ output: "" }),
          }),
          ({ id }) => id,
        );

        expect(
          Array.filter(
            requestedTools,
            (tool) =>
              !(
                Object.hasOwn(SANDBOX_IMAGE_MANIFEST.tools, tool) ||
                Array.contains(provisioned, `provision:${tool}`)
              ),
          ),
        ).toEqual([]);
      }),
  );

  it.effect("caches the pnpm store inside the repository, keyed on the lockfile", () =>
    Effect.gen(function* () {
      const configuration = yield* decodeWorkspaceConfiguration(
        workspaceConfiguration({ packageManager: "pnpm", packageManagerPinned: true }),
      );

      expect(configuration.cache).toEqual([
        { name: "pnpm-store", paths: [".pnpm-store"], key_files: ["pnpm-lock.yaml"] },
      ]);
      expect(configuration.toolchain?.setup).toContain(
        "pnpm config set --location=global store-dir .pnpm-store",
      );
    }),
  );
});
