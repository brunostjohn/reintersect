import type { HarnessKind } from "@reintersect/effect/ai/harness";
import type { ReadSandboxFile } from "./types";
import { BRUNO_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { isMainAgentMessagePart } from "@reintersect/database/agentTranscript";
import { Effect, Option, Ref, Schema } from "effect";
import { loadAssistantTranscriptRows } from "#ai/transcript/index";
import { ACTIVITY_TEST_TURN } from "./activityTestFixtures";
import { makeHarnessActivityRecorder } from "./harnessActivityRecorder";

class SandboxFileMissingError extends Schema.TaggedError<SandboxFileMissingError>()(
  "SandboxFileMissingError",
  { path: Schema.String },
) {}

const NO_SANDBOX_FILES: ReadSandboxFile<SandboxFileMissingError> = (path) =>
  Effect.fail(new SandboxFileMissingError({ path }));

const HARNESS_MODELS = {
  claudeCode: { modelProvider: "AnthropicClaudeCode", modelId: "claude-opus-5-5" },
  codex: { modelProvider: "OpenAICodex", modelId: "gpt-5.5" },
} as const;

export const seedHarnessConversation = (agentKind: HarnessKind) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.memberAgentConversation.create({
      data: {
        memberId: BRUNO_MEMBER_ID,
        organizationId: REINTERSECT_ORG_ID,
        conversationType: agentKind,
        ...HARNESS_MODELS[agentKind],
      },
      select: { id: true },
    });
  });

interface HarnessRecorderOptions {
  readonly conversationId: string;
  readonly agentKind: HarnessKind;
  readonly secrets?: ReadonlyArray<string>;
}

export const harnessRecorderFor = ({
  conversationId,
  agentKind,
  secrets = [],
}: HarnessRecorderOptions) =>
  Effect.gen(function* () {
    return yield* makeHarnessActivityRecorder({
      ...ACTIVITY_TEST_TURN,
      agentKind,
      conversationId,
      assistantMessageId: yield* Ref.make("assistant-1"),
      readSandboxFile: NO_SANDBOX_FILES,
      secrets,
    });
  });

export const subagentOf = (conversationId: string, toolCallId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const task = yield* db.memberAgentConversationTask.findUniqueOrThrow({
      where: { conversationId_toolCallId: { conversationId, toolCallId } },
      select: {
        state: true,
        summary: true,
        harnessAgentId: true,
        subagentConversation: {
          select: {
            id: true,
            parentId: true,
            memberId: true,
            organizationId: true,
            conversationType: true,
            title: true,
            modelId: true,
            assistantMessages: { select: { id: true, completedAt: true } },
          },
        },
      },
    });
    const { subagentConversation, ...row } = task;
    const child = Option.fromNullable(subagentConversation);

    if (Option.isNone(child)) {
      return {
        ...row,
        child,
        parts: [],
        first: undefined,
        texts: [],
        fromMainAgent: [],
        outputs: [],
        rowCount: 0,
        completed: false,
      };
    }

    const [message] = child.value.assistantMessages;

    if (message === undefined) throw new Error("The subagent conversation has no reply");

    const stored = yield* loadAssistantTranscriptRows({
      conversationId: child.value.id,
      messageId: message.id,
    });
    const { parts } = stored.message;

    return {
      ...row,
      child,
      parts: parts.map(({ type }) => type),
      first: parts[0],
      texts: parts.flatMap((part) => (part.type === "text" ? [part.text] : [])),
      fromMainAgent: parts.flatMap((part) =>
        part.type === "text" && isMainAgentMessagePart(part) ? [part.text] : [],
      ),
      outputs: parts.flatMap((part) => ("output" in part ? [part.output] : [])),
      rowCount: stored.fingerprints.size,
      completed: message.completedAt !== null,
    };
  });
