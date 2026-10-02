import type { AgentUIMessage } from "#exports/ai/index";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { transcriptRows } from "@reintersect/database/agentTranscript";
import { Effect, Layer } from "effect";
import {
  decodeWorkspaceConfiguration,
  MAX_WORKSPACE_CONFIGURATION_BYTES,
  MAX_WORKSPACE_CONFIGURATION_COMMANDS,
  serializeWorkspaceConfiguration,
  validateWorkspaceConfiguration,
} from "./codingWorkspaceConfiguration";
import {
  latestWorkspaceConfigurationApproval,
  WORKSPACE_CONFIGURATION_APPROVAL_REPLY,
  workspaceConfigurationApprovalQuestion,
  workspaceConfigurationApproved,
} from "./codingWorkspaceConfigurationPullRequest";

const REPOSITORY = "reintersect/reintersect";

const multiChoiceMessage = (part: Record<string, unknown>) =>
  ({ id: "assistant-1", role: "assistant", parts: [part] }) as unknown as AgentUIMessage;

const approvalPart = (overrides: Record<string, unknown> = {}) => ({
  type: "tool-multiChoice",
  toolCallId: "call-1",
  state: "output-available",
  input: { questions: [] },
  output: {
    answers: [
      {
        question: workspaceConfigurationApprovalQuestion(REPOSITORY),
        selected: "reply",
        reply: WORKSPACE_CONFIGURATION_APPROVAL_REPLY,
      },
    ],
  },
  ...overrides,
});

const storedAssistantMessage = (message: AgentUIMessage) => {
  const { segments, items, details } = transcriptRows({
    conversationId: "conversation-1",
    parentEvent: { id: "event-1", sortPath: "event-1" },
    message,
    settled: true,
  });

  return {
    id: message.id,
    message: { ...message, parts: [] },
    segments,
    items: items.map((item) => ({
      ...item,
      detail: details.find(({ itemId }) => itemId === item.id) ?? null,
    })),
  };
};

const prismaWithLatestMessage = (message: AgentUIMessage | null) =>
  Layer.succeed(PrismaService, {
    memberAgentConversationEvent: {
      findFirst: () =>
        Effect.succeed(
          message === null ? null : { assistantMessage: storedAssistantMessage(message) },
        ),
    },
  } as never);

describe("reintersect.toml", () => {
  it("approves only an exact multiChoice approval selection", () => {
    expect(workspaceConfigurationApproved(multiChoiceMessage(approvalPart()), REPOSITORY)).toBe(
      true,
    );
    expect(
      workspaceConfigurationApproved(multiChoiceMessage(approvalPart()), "reintersect/other"),
    ).toBe(false);
    expect(
      workspaceConfigurationApproved(
        multiChoiceMessage(
          approvalPart({
            output: {
              answers: [
                {
                  question: workspaceConfigurationApprovalQuestion(REPOSITORY),
                  selected: "reply",
                  reply: "Not now",
                },
              ],
            },
          }),
        ),
        REPOSITORY,
      ),
    ).toBe(false);
    expect(
      workspaceConfigurationApproved(
        multiChoiceMessage(
          approvalPart({
            output: {
              answers: [
                {
                  question: workspaceConfigurationApprovalQuestion(REPOSITORY),
                  selected: "userTyped",
                  answer: WORKSPACE_CONFIGURATION_APPROVAL_REPLY,
                },
              ],
            },
          }),
        ),
        REPOSITORY,
      ),
    ).toBe(false);
    expect(
      workspaceConfigurationApproved(
        multiChoiceMessage(approvalPart({ state: "input-available", output: undefined })),
        REPOSITORY,
      ),
    ).toBe(false);
    expect(
      workspaceConfigurationApproved(
        multiChoiceMessage(approvalPart({ output: { unexpected: true } })),
        REPOSITORY,
      ),
    ).toBe(false);
  });

  it.effect("requires the approval on the latest assistant message", () =>
    Effect.gen(function* () {
      const approvedNow = yield* latestWorkspaceConfigurationApproval(
        "conversation-1",
        REPOSITORY,
      ).pipe(Effect.provide(prismaWithLatestMessage(multiChoiceMessage(approvalPart()))));
      const unapprovedLatest = yield* latestWorkspaceConfigurationApproval(
        "conversation-1",
        REPOSITORY,
      ).pipe(
        Effect.provide(
          prismaWithLatestMessage(
            multiChoiceMessage({ type: "text", text: "approved in an earlier turn, not here" }),
          ),
        ),
      );
      const noAssistantMessage = yield* latestWorkspaceConfigurationApproval(
        "conversation-1",
        REPOSITORY,
      ).pipe(Effect.provide(prismaWithLatestMessage(null)));

      expect(approvedNow).toBe(true);
      expect(unapprovedLatest).toBe(false);
      expect(noAssistantMessage).toBe(false);
    }),
  );

  it.effect("decodes and normalizes a supported workspace configuration", () =>
    Effect.gen(function* () {
      const configuration = yield* decodeWorkspaceConfiguration(`
version = 1

[toolchain]
tools = ["pnpm"]
versions = { pnpm = "11.15.1" }
setup = ["pnpm install"]

[workspace]
init = ["pnpm lint"]
timeout_seconds = 120

[[cache]]
name = "dependencies"
paths = ["./node_modules/"]
key_files = ["./pnpm-lock.yaml"]
`);

      expect(configuration.cache?.[0]).toMatchObject({
        name: "dependencies",
        paths: ["node_modules"],
        key_files: ["pnpm-lock.yaml"],
      });
    }),
  );

  it.effect("serializes structured input as stable canonical TOML", () =>
    Effect.gen(function* () {
      const input = {
        cache: [
          {
            key_files: ["./pnpm-lock.yaml"],
            paths: ["./node_modules/.pnpm/"],
            name: "pnpm-virtual-store",
          },
          { paths: [".turbo"], name: "turbo" },
        ],
        workspace: {
          timeout_seconds: 900,
          init: ["pnpm install --frozen-lockfile"],
        },
        toolchain: { tools: ["node", "pnpm"] as const },
        version: 1 as const,
      };
      const first = yield* serializeWorkspaceConfiguration(input);
      const second = yield* serializeWorkspaceConfiguration(input);

      expect(first).toBe(`version = 1

[toolchain]
tools = [ "node", "pnpm" ]

[workspace]
init = [ "pnpm install --frozen-lockfile" ]
timeout_seconds = 900

[[cache]]
name = "pnpm-virtual-store"
paths = [ "node_modules/.pnpm" ]
key_files = [ "pnpm-lock.yaml" ]

[[cache]]
name = "turbo"
paths = [ ".turbo" ]
`);
      expect(second).toBe(first);
      expect(yield* decodeWorkspaceConfiguration(first)).toEqual(
        yield* validateWorkspaceConfiguration(input),
      );
    }),
  );

  it.effect("serializes omitted optional sections", () =>
    Effect.gen(function* () {
      expect(yield* serializeWorkspaceConfiguration({ version: 1 })).toBe("version = 1\n");
    }),
  );

  it.effect("rejects structured input whose canonical TOML is oversized", () =>
    Effect.gen(function* () {
      const oversized = yield* Effect.either(
        serializeWorkspaceConfiguration({
          version: 1,
          toolchain: {
            setup: Array.from({ length: 9 }, () => "x".repeat(8192)),
          },
        }),
      );

      expect(oversized).toMatchObject({
        _tag: "Left",
        left: { _tag: "CodingWorkspaceConfigurationTooLargeError" },
      });
    }),
  );

  it.effect("rejects malformed, oversized, and unsafe configurations", () =>
    Effect.gen(function* () {
      const oversizedConfiguration = `x = "${"x".repeat(MAX_WORKSPACE_CONFIGURATION_BYTES)}"`;
      const malformed = yield* Effect.either(decodeWorkspaceConfiguration("version = ["));
      const oversized = yield* Effect.either(decodeWorkspaceConfiguration(oversizedConfiguration));

      const unsafe = yield* Effect.either(
        decodeWorkspaceConfiguration(`version = 1

[[cache]]
name = "dependencies"
paths = ["../node_modules"]`),
      );
      const globalStore = yield* Effect.either(
        validateWorkspaceConfiguration({
          version: 1,
          cache: [{ name: "pnpm-store", paths: ["~/.local/share/pnpm/store"] }],
        }),
      );
      const unknown = yield* Effect.either(
        decodeWorkspaceConfiguration(`version = 1
surprise = true`),
      );
      const invalidTool = yield* Effect.either(
        validateWorkspaceConfiguration({ version: 1, toolchain: { tools: ["ruby"] } }),
      );

      expect(malformed).toMatchObject({
        _tag: "Left",
        left: { _tag: "CodingWorkspaceConfigurationParseError" },
      });
      expect(oversized).toMatchObject({
        _tag: "Left",
        left: { _tag: "CodingWorkspaceConfigurationTooLargeError" },
      });
      expect(unsafe).toMatchObject({
        _tag: "Left",
        left: {
          _tag: "CodingWorkspaceConfigurationInvalidError",
          message:
            "cache[0].paths[0]: cache paths must be non-empty and stay within the repository.",
        },
      });
      expect(unknown).toMatchObject({
        _tag: "Left",
        left: {
          _tag: "CodingWorkspaceConfigurationInvalidError",
          message: expect.stringContaining("surprise: unsupported field."),
        },
      });
      expect(unknown._tag === "Left" ? unknown.left.message : "").not.toContain("true");
      expect(globalStore).toMatchObject({
        _tag: "Left",
        left: {
          _tag: "CodingWorkspaceConfigurationInvalidError",
          message:
            "cache[0].paths[0]: cache paths must be non-empty and stay within the repository.",
        },
      });
      expect(globalStore._tag === "Left" ? globalStore.left.message : "").not.toContain(".local");
      expect(invalidTool).toMatchObject({
        _tag: "Left",
        left: {
          _tag: "CodingWorkspaceConfigurationInvalidError",
          message: expect.stringContaining("toolchain.tools[0]"),
        },
      });
      expect(invalidTool._tag === "Left" ? invalidTool.left.message : "").not.toContain("ruby");
    }),
  );

  it.effect("rejects duplicate cache names and excessive setup work", () =>
    Effect.gen(function* () {
      const duplicate = yield* Effect.either(
        decodeWorkspaceConfiguration(`version = 1

[[cache]]
name = "dependencies"
paths = ["node_modules"]

[[cache]]
name = "dependencies"
paths = [".cache"]`),
      );
      const commands = Array.from(
        { length: MAX_WORKSPACE_CONFIGURATION_COMMANDS + 1 },
        () => "echo setup",
      )
        .map((command) => JSON.stringify(command))
        .join(", ");
      const excessive = yield* Effect.either(
        decodeWorkspaceConfiguration(`version = 1

[toolchain]
setup = [${commands}]`),
      );

      expect(duplicate).toMatchObject({
        _tag: "Left",
        left: { _tag: "CodingWorkspaceConfigurationInvalidError" },
      });
      expect(excessive).toMatchObject({
        _tag: "Left",
        left: { _tag: "CodingWorkspaceConfigurationInvalidError" },
      });
    }),
  );

  it.effect("bounds schema failures and omits submitted values", () =>
    Effect.gen(function* () {
      const result = yield* Effect.either(
        validateWorkspaceConfiguration({
          version: 1,
          unexpectedOne: "secret-one",
          unexpectedTwo: "secret-two",
          unexpectedThree: "secret-three",
          unexpectedFour: "secret-four",
          unexpectedFive: "secret-five",
          unexpectedSix: "secret-six",
        }),
      );

      expect(result).toMatchObject({
        _tag: "Left",
        left: { _tag: "CodingWorkspaceConfigurationInvalidError" },
      });
      if (result._tag === "Right") return;

      expect(result.left.message.match(/unsupported field/g)?.length ?? 0).toBeLessThanOrEqual(5);
      expect(result.left.message).not.toContain("secret");
      expect(result.left.message).not.toContain("unexpectedSix");
    }),
  );
});
