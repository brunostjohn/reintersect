import type { ClientToolName, ClientTools } from "#ai/clientTools/index";
import type { AgentUIMessage } from "#exports/ai/index";
import { PrismaService } from "@reintersect/database";
import { diffTranscriptRows, transcriptRows } from "@reintersect/database/agentTranscript";
import { validateUIMessages } from "@reintersect/effect/ai";
import { AGENT_CLIENT_TOOL_ACTS, activitySubjectKey } from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { Array, Clock, Effect, Option, Predicate, pipe } from "effect";
import { loadAssistantTranscriptRows, writeTranscriptDiff } from "#ai/transcript/index";
import { clearActivityForActs, clearAgentQuestionForAll } from "#lib/notifications/activityWriter";

interface ResolveClientToolCallOptions<Name extends ClientToolName> {
  readonly chatId: string;
  readonly messageId: string;
  readonly toolCallId: string;
  readonly toolName: Name;
  readonly subject: { memberId: string; orgId: string; userId: string };
  readonly output: ClientTools[Name]["output"];
}

type AgentUIMessagePart = AgentUIMessage["parts"][number];

const isPendingCall = (
  part: AgentUIMessagePart,
  toolCallId: string,
  toolName: ClientToolName,
): part is Extract<
  AgentUIMessagePart,
  { type: `tool-${ClientToolName}`; state: "input-available" }
> =>
  part.type === `tool-${toolName}` &&
  "toolCallId" in part &&
  part.toolCallId === toolCallId &&
  "state" in part &&
  part.state === "input-available";

interface ReviseClientToolCallsOptions {
  readonly conversationId: string;
  readonly messageId: string;
  readonly revise: (message: AgentUIMessage) => Option.Option<AgentUIMessage>;
}

export const reviseClientToolCalls = Effect.fn("ai.reviseClientToolCalls")(function* ({
  conversationId,
  messageId,
  revise,
}: ReviseClientToolCallsOptions) {
  const db = yield* PrismaService;

  const turn = yield* db.memberAgentConversationEvent
    .findFirst({
      where: { conversationId, assistantMessageId: messageId },
      select: { id: true, sortPath: true, assistantMessage: { select: { completedAt: true } } },
    })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(turn)) {
    yield* Effect.logError("Client tool call refers to a message outside its conversation", {
      chatId: conversationId,
      messageId,
    });

    return Option.none<AgentUIMessage>();
  }

  const { assistantMessage, ...parentEvent } = turn.value;
  const settled = Predicate.isNotNullable(assistantMessage?.completedAt);
  const loaded = yield* loadAssistantTranscriptRows({ conversationId, messageId });
  const stored = yield* validateUIMessages<AgentUIMessage>({ messages: [loaded.message] }).pipe(
    Effect.map(Array.head),
    Effect.catchTag("AiGenerationError", () =>
      Effect.logWarning("Could not revise a stored reply that fails validation", {
        chatId: conversationId,
        messageId,
      }).pipe(Effect.as(Option.none<AgentUIMessage>())),
    ),
  );
  const revised = Option.flatMap(stored, revise);

  if (Option.isNone(revised)) return revised;

  const next = transcriptRows({ conversationId, parentEvent, message: revised.value, settled });

  yield* db.$transaction(
    writeTranscriptDiff({
      conversationId,
      messageId,
      diff: diffTranscriptRows({ previous: loaded.fingerprints, next }),
      messageColumns: next.message,
      messageWrite: settled ? { _tag: "Revise" } : { _tag: "Step" },
      reopen: false,
    }),
  );

  return revised;
});

export const resolveClientToolCall = Effect.fn("ai.resolveClientToolCall")(function* <
  Name extends ClientToolName,
>({
  chatId,
  messageId,
  toolCallId,
  toolName,
  output,
  subject,
}: ResolveClientToolCallOptions<Name>) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  const resolved = yield* reviseClientToolCalls({
    conversationId: chatId,
    messageId,
    revise: (message) =>
      pipe(
        Option.liftPredicate(message, ({ parts }) =>
          parts.some((part) => isPendingCall(part, toolCallId, toolName)),
        ),
        Option.map(
          (pending) =>
            ({
              ...pending,
              parts: Array.map(pending.parts, (part) =>
                isPendingCall(part, toolCallId, toolName)
                  ? { ...part, state: "output-available" as const, output }
                  : part,
              ),
            }) as AgentUIMessage,
        ),
      ),
  }).pipe(Effect.annotateLogs({ toolCallId }));

  if (Option.isNone(resolved)) return resolved;

  yield* clearActivityForActs({
    refs: [{ memberId: subject.memberId, subjectKey: activitySubjectKey("agentChat", chatId) }],
    acts: AGENT_CLIENT_TOOL_ACTS,
  }).pipe(
    Effect.zipRight(clearAgentQuestionForAll(chatId)),
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Failed to clear agent chat Activity items after a client tool", {
        cause,
        chatId,
      }),
    ),
  );

  const resolvedAt = yield* Clock.currentTimeMillis;

  yield* db.memberAgentConversation
    .findUnique({ where: { id: chatId }, select: { conversationType: true } })
    .pipe(
      Effect.flatMap(Option.fromNullable),
      Effect.flatMap(({ conversationType }) =>
        analytics.forSubject(subject).capture(
          "agent_client_tool_resolved",
          {
            conversation_id: chatId,
            message_id: messageId,
            tool_call_id: toolCallId,
            tool_name: toolName,
            resolution: "answered",
            agent_kind: conversationType,
            $insert_id: `agent-client-tool-${messageId}-${toolCallId}`,
          },
          { timestamp: new Date(resolvedAt) },
        ),
      ),
      Effect.catchAllCause(() => Effect.void),
    );

  return resolved;
});
