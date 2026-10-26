import type { TranscriptPendingClientTool } from "@reintersect/database/agentTranscript";
import type { ActivitySignalBuilderInput } from "#activity/notificationSignals";
import type { AgentChat, AgentPlacement } from "./agentChat";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import { agentRequestSignals, loadAgentChat } from "./agentChat";

interface RunPayload {
  readonly conversationId: string;
  readonly streamId?: string | undefined;
  readonly runEventId?: string | undefined;
}

type RunInput = ActivitySignalBuilderInput<RunPayload>;

const loadRun = Effect.fn("activity.signals.agentRun")(function* ({
  conversationId,
  runEventId,
}: RunPayload) {
  const db = yield* PrismaService;

  const event = yield* db.memberAgentConversationEvent.findFirst({
    where:
      runEventId === undefined
        ? { conversationId, parentId: null, assistantMessageId: { not: null } }
        : { id: runEventId, conversationId },
    orderBy: { sortPath: "desc" },
    select: {
      id: true,
      assistantMessage: {
        select: {
          id: true,
          triggeredById: true,
          transcriptSummary: true,
          completedAt: true,
          updatedAt: true,
        },
      },
    },
  });

  return Option.flatMap(Option.fromNullable(event), ({ id, assistantMessage }) =>
    Option.map(Option.fromNullable(assistantMessage), (message) => ({
      eventId: id,
      messageId: message.id,
      triggeredById: message.triggeredById,
      summary: message.transcriptSummary,
      endedAt: (message.completedAt ?? message.updatedAt).getTime(),
    })),
  );
});

type AgentRun = Option.Option.Value<Effect.Effect.Success<ReturnType<typeof loadRun>>>;

interface RunContext {
  readonly chat: AgentChat;
  readonly run: AgentRun;
  readonly starterId: string;
  readonly runKey: string;
}

const withRun = <A, E, R>(
  { payload, memberIds }: RunInput,
  build: (context: RunContext) => Effect.Effect<ReadonlyArray<A>, E, R>,
) =>
  Effect.gen(function* () {
    const run = yield* loadRun(payload);
    const chat = yield* loadAgentChat({ conversationId: payload.conversationId, memberIds });

    if (Option.isNone(run) || Option.isNone(chat)) return [];

    return yield* build({
      chat: chat.value,
      run: run.value,
      starterId: run.value.triggeredById ?? chat.value.ownerId,
      runKey: payload.streamId ?? run.value.eventId,
    });
  });

const PENDING_PLACEMENTS: Readonly<
  Record<TranscriptPendingClientTool["type"], Pick<AgentPlacement, "reason" | "verb">>
> = {
  "tool-createConnection": { reason: "agentApproval", verb: "approve" },
  "tool-multiChoice": { reason: "agentQuestion", verb: "answer" },
};

interface PendingToolSignalsOptions {
  readonly input: RunInput;
  readonly kind: "agent-needs-attention" | "agent-needs-attention-shared";
  readonly placementOf: (
    pending: TranscriptPendingClientTool,
  ) => Pick<AgentPlacement, "reason" | "verb">;
}

const pendingToolSignals = ({ input, kind, placementOf }: PendingToolSignalsOptions) =>
  withRun(input, ({ chat, run, starterId }) =>
    Effect.succeed(
      Option.match(Array.head(run.summary?.pendingClientTools ?? []), {
        onNone: () => [],
        onSome: (pending) => {
          const identity = `toolCall:${run.messageId}:${pending.toolCallId}`;

          return agentRequestSignals({
            kind,
            chat,
            occurrenceKey: identity,
            occurredAt: run.endedAt,
            starterId,
            memberIds: input.memberIds,
            placementOf: () => ({
              ...placementOf(pending),
              tier: "needsYou",
              target: null,
              request: identity,
            }),
          });
        },
      }),
    ),
  );

export const runAttentionSignals = (input: RunInput) =>
  pendingToolSignals({
    input,
    kind: "agent-needs-attention",
    placementOf: (pending) => PENDING_PLACEMENTS[pending.type],
  });

export const needsAttentionSharedSignals = (input: RunInput) =>
  pendingToolSignals({
    input,
    kind: "agent-needs-attention-shared",
    placementOf: () => ({ reason: "agentNeedsInput", verb: "answer" }),
  });

const APPROVAL_REQUESTED_STATE = "approval-requested";

export const toolApprovalSignals = (input: RunInput) =>
  withRun(input, ({ chat, run, starterId }) =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const item = yield* db.memberAgentConversationAssistantItem.findFirst({
        where: {
          assistantMessageId: run.messageId,
          preview: { path: ["state"], equals: APPROVAL_REQUESTED_STATE },
        },
        orderBy: { partIndex: "desc" },
        select: { toolCallId: true },
      });

      if (item === null) return [];

      const identity = `toolCall:${run.messageId}:${item.toolCallId}`;

      return agentRequestSignals({
        kind: "agent-tool-approval",
        chat,
        occurrenceKey: identity,
        occurredAt: run.endedAt,
        starterId,
        memberIds: input.memberIds,
        placementOf: () => ({
          reason: "agentApproval",
          tier: "needsYou",
          verb: "approve",
          target: item.toolCallId,
          request: identity,
        }),
      });
    }),
  );

export const taskOutcomeSignals = (input: RunInput) =>
  withRun(input, ({ chat, run, starterId, runKey }) =>
    Effect.succeed(
      Option.match(Option.fromNullable(run.summary?.outcome), {
        onNone: () => [],
        onSome: ({ kind }) =>
          agentRequestSignals({
            kind: "agent-task-outcome",
            chat,
            occurrenceKey: `run:${runKey}:outcome`,
            occurredAt: run.endedAt,
            starterId,
            memberIds: input.memberIds,
            placementOf: (memberId): AgentPlacement =>
              kind === "failed"
                ? {
                    reason: "agentFailed",
                    tier: memberId === starterId ? "needsYou" : "worthKnowing",
                    verb: "retry",
                    target: null,
                    request: memberId === starterId ? `run:${runKey}` : null,
                  }
                : {
                    reason: "agentDone",
                    tier: "worthKnowing",
                    verb: "openChat",
                    target: null,
                    request: null,
                  },
          }),
      }),
    ),
  );

export const changesReadySignals = (input: RunInput) =>
  withRun(input, ({ chat, run, starterId, runKey }) =>
    Effect.succeed(
      Array.isNonEmptyReadonlyArray(run.summary?.fileChangeFingerprints ?? [])
        ? agentRequestSignals({
            kind: "agent-changes-ready",
            chat,
            occurrenceKey: `run:${runKey}:changes`,
            occurredAt: run.endedAt,
            starterId,
            memberIds: input.memberIds,
            placementOf: (memberId) => ({
              reason: "agentChanges",
              tier: memberId === starterId ? "needsYou" : "worthKnowing",
              verb: "review",
              target: null,
              request: memberId === starterId ? `run:${runKey}:review` : null,
            }),
          })
        : [],
    ),
  );
