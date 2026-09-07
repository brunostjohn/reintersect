import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit } from "effect";
import {
  CodingWorkspaceConfigurationInvalidError,
  decodeWorkspaceConfiguration,
  serializeWorkspaceConfiguration,
  validateWorkspaceConfiguration,
} from "./codingWorkspaceConfiguration";
import {
  normalizeWorkspaceScripts,
  workspaceScriptResources,
} from "./codingWorkspaceScriptConfiguration";

describe("workspace script configuration", () => {
  it.effect("round trips ordered strings, parallel groups and anonymous dependency commands", () =>
    Effect.gen(function* () {
      const configuration = yield* validateWorkspaceConfiguration({
        version: 1,
        toolchain: {
          setup: [
            "echo prepare",
            { command: "echo independent", after: [], requires: {} },
            { parallel: ["echo a", "echo b"], requires: { tools: ["python"] } },
          ],
        },
        workspace: {
          init: [
            { command: "echo install", id: "dependencies", requires: { tools: ["pnpm"] } },
            { command: "echo images", after: [], requires: { images: ["redis:7"] } },
            { command: "echo build", after: ["dependencies"] },
            "echo finish",
          ],
        },
      });
      const content = yield* serializeWorkspaceConfiguration(configuration);
      const decoded = yield* decodeWorkspaceConfiguration(content);

      expect(decoded).toEqual(configuration);
      expect(content).not.toContain('id = "toolchain');
      expect(content).not.toContain('id = "workspace');
      expect(normalizeWorkspaceScripts(configuration.toolchain?.setup ?? [])).toEqual([
        { commands: ["echo prepare"] },
        { commands: ["echo independent"], id: undefined, after: [], requires: {} },
        { commands: ["echo a", "echo b"], requires: { tools: ["python"] } },
      ]);
    }),
  );

  it.effect(
    "allows the same explicit ID in different phases and forward acyclic dependencies",
    () =>
      Effect.gen(function* () {
        const result = yield* validateWorkspaceConfiguration({
          version: 1,
          toolchain: {
            setup: [
              { command: "echo later", id: "first", after: ["second"] },
              { command: "echo first", id: "second", after: [] },
            ],
          },
          workspace: { init: [{ command: "echo init", id: "first" }] },
        });

        expect(result.toolchain?.setup).toHaveLength(2);
      }),
  );

  it.effect("rejects duplicate IDs, missing IDs, self dependencies and implicit cycles", () =>
    Effect.gen(function* () {
      const cases = [
        {
          entries: [
            { command: "a", id: "same" },
            { command: "b", id: "same" },
          ],
          message: "Command IDs must be unique within a phase.",
        },
        {
          entries: [{ command: "a", after: ["missing"] }],
          message: "Command dependencies must reference explicit IDs within the same phase.",
        },
        {
          entries: [{ command: "a", id: "self", after: ["self"] }],
          message: "Command dependencies must not contain cycles or self-dependencies.",
        },
        {
          entries: [
            { command: "a", after: ["last"] },
            { command: "b", id: "last" },
          ],
          message: "Command dependencies must not contain cycles or self-dependencies.",
        },
        {
          entries: [
            { command: "a", after: ["last"] },
            { command: "b", after: [] },
            { command: "c", id: "last" },
          ],
          message: "Command dependencies must not contain cycles or self-dependencies.",
        },
        {
          entries: [
            { command: "a", id: "first", after: ["last"] },
            { parallel: ["b", "c"] },
            { command: "d", id: "last" },
          ],
          message: "Command dependencies must not contain cycles or self-dependencies.",
        },
      ];

      yield* Effect.forEach(cases, ({ entries, message }) =>
        Effect.gen(function* () {
          const result = yield* Effect.exit(
            validateWorkspaceConfiguration({ version: 1, workspace: { init: entries } }),
          );

          expect(result).toEqual(
            Exit.fail(
              new CodingWorkspaceConfigurationInvalidError({
                message: `workspace.init: ${message}`,
              }),
            ),
          );
        }),
      );
    }),
  );

  it.effect("does not expose positional node IDs or accept cross-phase references", () =>
    Effect.gen(function* () {
      const missingReference = new CodingWorkspaceConfigurationInvalidError({
        message:
          "workspace.init: Command dependencies must reference explicit IDs within the same phase.",
      });
      const crossPhase = yield* Effect.exit(
        validateWorkspaceConfiguration({
          version: 1,
          toolchain: { setup: [{ command: "a", id: "prepare" }] },
          workspace: { init: [{ command: "b", after: ["prepare"] }] },
        }),
      );
      const positional = yield* Effect.exit(
        validateWorkspaceConfiguration({
          version: 1,
          workspace: { init: ["a", { command: "b", after: ["0"] }] },
        }),
      );

      expect(crossPhase).toEqual(Exit.fail(missingReference));
      expect(positional).toEqual(Exit.fail(missingReference));
    }),
  );

  it.effect("counts each grouped command together with system packages and both phases", () =>
    Effect.gen(function* () {
      const input = {
        version: 1,
        toolchain: {
          system_packages: ["jq"],
          setup: [{ parallel: Array.from({ length: 30 }, () => "echo setup") }],
        },
        workspace: { init: ["echo init"] },
      };

      expect(yield* Effect.exit(validateWorkspaceConfiguration(input))).toEqual(
        Exit.succeed(input),
      );
      expect(
        yield* Effect.exit(
          validateWorkspaceConfiguration({
            ...input,
            workspace: { init: ["echo init", { command: "echo overflow" }] },
          }),
        ),
      ).toEqual(
        Exit.fail(
          new CodingWorkspaceConfigurationInvalidError({
            message: "Workspace setup is limited to 32 commands.",
          }),
        ),
      );
    }),
  );

  it.effect(
    "unions and deduplicates requested resources and bounds aggregate image requirements",
    () =>
      Effect.gen(function* () {
        const configuration = yield* validateWorkspaceConfiguration({
          version: 1,
          toolchain: {
            tools: ["node"],
            setup: [{ command: "a", requires: { tools: ["pnpm", "node"], images: ["redis:7"] } }],
          },
          docker: { images: ["redis:7"] },
          workspace: {
            init: [
              { parallel: ["b", "c"], requires: { tools: ["python"], images: ["postgres:17"] } },
            ],
          },
        });

        expect(workspaceScriptResources(configuration)).toEqual({
          tools: ["node", "pnpm", "python"],
          images: ["redis:7", "postgres:17"],
        });
        expect(
          yield* Effect.exit(
            validateWorkspaceConfiguration({
              version: 1,
              docker: { images: Array.from({ length: 16 }, (_, index) => `image:${index}`) },
              workspace: { init: [{ command: "a", requires: { images: ["overflow:1"] } }] },
            }),
          ),
        ).toEqual(
          Exit.fail(
            new CodingWorkspaceConfigurationInvalidError({
              message: "Workspace setup is limited to 16 distinct Docker images.",
            }),
          ),
        );
      }),
  );

  it.effect("rejects unsupported group fields, empty groups and unknown requirement tools", () =>
    Effect.forEach(
      [
        { parallel: [] },
        { parallel: ["a"], id: "group" },
        { parallel: ["a"], after: [] },
        { command: "a", requires: { tools: ["ruby"] } },
        { command: "a", requires: { surprise: true } },
      ],
      (entry) =>
        Effect.gen(function* () {
          const result = yield* Effect.exit(
            validateWorkspaceConfiguration({
              version: 1,
              workspace: { init: [entry] },
            }),
          );

          expect(Exit.isFailure(result)).toBe(true);
        }),
    ),
  );
});
