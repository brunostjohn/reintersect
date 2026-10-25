import type { HarnessKind } from "@reintersect/effect/ai/harness";
import type { AgentCompactionAbandonReason } from "@reintersect/effect/services";
import type { TurnUser } from "#ai/agentTurnContext";
import type { PendingCompactionEvent } from "#ai/compaction/index";
import type { SegmentBoundaryRefs } from "#ai/splitSteerSegments";
import { AnalyticsService } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Effect, Fiber, Match, Option, Ref, Schema } from "effect";
import {
  abandonCompactionEvent,
  beginCompactionEvent,
  completeCompactionEvent,
  keepCompactionEventAlive,
} from "#ai/compaction/index";
import { armSegmentBoundary } from "#ai/splitSteerSegments";

const HarnessCompaction = Schema.Struct({
  summary: Schema.String,
  trigger: Schema.optional(Schema.String),
  tokensBefore: Schema.optionalWith(Schema.Number, { default: () => 0 }),
});

const ClaudeCompactionStatus = Schema.Struct({
  type: Schema.Literal("system"),
  subtype: Schema.Literal("status"),
  status: Schema.optional(Schema.NullOr(Schema.String)),
  compact_result: Schema.optional(Schema.Literal("success", "failed")),
});

type CompactionOutcome =
  | {
      readonly outcome: "compacted";
      readonly tokens_before: number;
      readonly trigger: "manual" | "automatic";
    }
  | {
      readonly outcome: "abandoned";
      readonly reason: AgentCompactionAbandonReason;
      readonly trigger: "automatic";
    };

interface LiveCompaction {
  readonly event: PendingCompactionEvent;
  readonly heartbeat: Fiber.RuntimeFiber<unknown>;
}

export interface HarnessLiveCompactionOptions extends SegmentBoundaryRefs {
  readonly conversationId: string;
  readonly kind: HarnessKind;
  readonly user: TurnUser;
  readonly replyMessageId: Ref.Ref<string>;
  readonly commitInitiator: Ref.Ref<string | undefined>;
}

export const makeHarnessLiveCompaction = Effect.fn("ai.harness.makeLiveCompaction")(function* (
  options: HarnessLiveCompactionOptions,
) {
  const scope = yield* Effect.scope;
  const live = yield* Ref.make(Option.none<LiveCompaction>());
  const stepped = yield* Ref.make(false);

  const { conversationId, kind, user } = options;
  const settleFailure = logAndIgnoreFailure({
    label: "Failed to track the agent's compaction",
    context: { conversationId },
  });

  const capture = (event: PendingCompactionEvent, outcome: CompactionOutcome) =>
    Effect.flatMap(AnalyticsService, (analytics) =>
      analytics.forSubject(user).capture(
        "agent_conversation_compacted",
        {
          conversation_id: conversationId,
          agent_kind: kind,
          system_event_id: event.systemEventId,
          ...outcome,
          $insert_id: `agent-compaction-${event.systemEventId}`,
        },
        { timestamp: new Date(event.startedAtMs) },
      ),
    );

  const placement = Effect.gen(function* () {
    if (!(yield* Ref.get(stepped))) return yield* Ref.get(options.replyMessageId);

    const initiator = yield* Ref.get(options.commitInitiator);

    return yield* armSegmentBoundary({
      boundary: options.boundary,
      reason: "compaction",
      triggeredById: initiator ?? user.memberId,
    });
  });

  const disarmSplit = Ref.update(
    options.boundary,
    Option.filter(({ reason }) => reason !== "compaction"),
  );

  const begin = Effect.gen(function* () {
    if (Option.isSome(yield* Ref.get(live))) return;

    const begun = yield* beginCompactionEvent({
      conversationId,
      assistantMessageId: yield* placement,
    });

    if (Option.isNone(begun)) return yield* disarmSplit;

    const heartbeat = yield* keepCompactionEventAlive(begun.value.systemEventId).pipe(
      Effect.forkIn(scope),
    );

    yield* Ref.set(live, Option.some({ event: begun.value, heartbeat }));
  });

  const takeLive = Effect.gen(function* () {
    const taken = yield* Ref.getAndSet(live, Option.none<LiveCompaction>());

    if (Option.isSome(taken)) yield* Fiber.interrupt(taken.value.heartbeat);

    return Option.map(taken, ({ event }) => event);
  });

  const abandon = (reason: AgentCompactionAbandonReason) =>
    Effect.gen(function* () {
      const taken = yield* takeLive;

      if (Option.isNone(taken)) return;

      yield* disarmSplit;
      yield* abandonCompactionEvent({ conversationId, systemEventId: taken.value.systemEventId });
      yield* capture(taken.value, { outcome: "abandoned", reason, trigger: "automatic" });
    }).pipe(settleFailure);

  const onStatus = (rawValue: unknown) =>
    Option.match(Schema.decodeUnknownOption(ClaudeCompactionStatus)(rawValue), {
      onNone: () => Effect.void,
      onSome: (status) =>
        Match.value(status).pipe(
          Match.when({ status: "compacting" }, () => begin),
          Match.when({ compact_result: "failed" }, () => abandon("summarizer_failed")),
          Match.orElse(() => Effect.void),
        ),
    }).pipe(settleFailure);

  const onCompaction = Effect.fn("ai.harness.recordCompaction")(function* (output: unknown) {
    const { summary, trigger, tokensBefore } =
      yield* Schema.decodeUnknown(HarnessCompaction)(output);
    const event = yield* Option.match(yield* takeLive, {
      onSome: (pending) => Effect.succeedSome(pending),
      onNone: () =>
        Effect.flatMap(Ref.get(options.replyMessageId), (assistantMessageId) =>
          beginCompactionEvent({ conversationId, assistantMessageId }),
        ),
    });

    if (Option.isNone(event)) return;

    const { systemEventId, startedAtMs } = event.value;

    yield* completeCompactionEvent({ systemEventId, startedAtMs, summary, tokensBefore });
    yield* capture(event.value, {
      outcome: "compacted",
      tokens_before: tokensBefore,
      trigger: trigger === "manual" ? "manual" : "automatic",
    });
  });

  const onStepFinished = Ref.set(stepped, true).pipe(Effect.zipRight(abandon("summarizer_failed")));

  return { onStatus, onCompaction, onStepFinished, release: abandon("interrupted") };
});
