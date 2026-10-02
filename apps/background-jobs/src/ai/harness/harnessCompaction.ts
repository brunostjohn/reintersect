import type { HarnessKind } from "@reintersect/effect/ai/harness";
import type { ReasoningEffort } from "@reintersect/effect/schema";
import type { AgentCompactionAbandonReason } from "@reintersect/effect/services";
import type { TurnUser } from "#ai/agentTurnContext";
import type { CompactConversationResult } from "#ai/compaction/index";
import type { OpenedHarnessTurn } from "./harnessTurnStream";
import type { OpenHarnessTurnError, OpenHarnessTurnOptions } from "./types";
import { COMPACTION_SYSTEM_EVENT_KIND, PrismaService } from "@reintersect/database";
import { CompactionSystemEventDataSchema } from "@reintersect/effect/schema";
import { Effect, Option, Ref, Schema, type Scope, Stream } from "effect";
import {
  abandonCompactionEvent,
  COMPACTION_SUMMARIZE_TIMEOUT,
  completeCompactionEvent,
} from "#ai/compaction/index";
import { HarnessSessions } from "#services/harnessSessions";
import { harnessUIStream } from "./harnessStream";
import { abortUnfinishedHarnessTurn } from "./harnessTurnRelease";

const COMPACT_COMMAND = "/compact";

const HarnessCompactionSummary = Schema.Struct({
  summary: Schema.String,
  tokensBefore: Schema.optionalWith(Schema.Number, { default: () => 0 }),
});

type HarnessCompactionSummary = typeof HarnessCompactionSummary.Type;

const loadPendingCompaction = Effect.fn("ai.harness.compaction.loadPending")(function* (
  conversationId: string,
  systemEventId: string,
) {
  const db = yield* PrismaService;

  const event = yield* db.memberAgentConversationSystemEvent
    .findUnique({
      where: { id: systemEventId, conversationId, kind: COMPACTION_SYSTEM_EVENT_KIND },
      select: { data: true, createdAt: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  return Option.filter(event, ({ data }) =>
    Option.exists(
      Schema.decodeUnknownOption(CompactionSystemEventDataSchema)(data),
      ({ status }) => status === "pending",
    ),
  );
});

export interface CompactHarnessConversationOptions<R> {
  readonly conversationId: string;
  readonly systemEventId: string;
  readonly user: TurnUser;
  readonly kind: HarnessKind;
  readonly modelId: string;
  readonly reasoningEffort?: ReasoningEffort;
  readonly openTurn: (
    options: OpenHarnessTurnOptions,
  ) => Effect.Effect<OpenedHarnessTurn, OpenHarnessTurnError, R | Scope.Scope>;
}

export const compactHarnessConversation = Effect.fn("ai.harness.compactConversation")(function* <R>(
  options: CompactHarnessConversationOptions<R>,
) {
  const sessions = yield* HarnessSessions;

  const { conversationId, systemEventId } = options;
  const abandon = (reason: AgentCompactionAbandonReason) =>
    abandonCompactionEvent({ conversationId, systemEventId }).pipe(
      Effect.as(Option.some<CompactConversationResult>({ outcome: "abandoned", reason })),
    );

  if (options.kind === "codex") {
    yield* Effect.logWarning("Codex cannot compact on request, so the compaction was dropped", {
      conversationId,
      systemEventId,
    });
    yield* abandonCompactionEvent({ conversationId, systemEventId });

    return Option.none<CompactConversationResult>();
  }

  const pending = yield* loadPendingCompaction(conversationId, systemEventId);

  if (Option.isNone(pending)) {
    return Option.some<CompactConversationResult>({ outcome: "already-settled" });
  }

  const row = yield* sessions.load(conversationId);

  if (Option.isNone(row)) return yield* abandon("nothing_to_compact");

  const { turn } = yield* options.openTurn({
    conversationId,
    user: options.user,
    kind: options.kind,
    modelId: options.modelId,
    reasoningEffort: options.reasoningEffort,
    tools: {},
    instructionsForNewSession: row.value.instructions,
    toolSpecsForNewSession: row.value.toolSpecs,
    streamId: systemEventId,
  });
  const summary = yield* Ref.make(Option.none<HarnessCompactionSummary>());

  yield* Effect.addFinalizer(() => abortUnfinishedHarnessTurn({ turn, conversationId }));

  const failed = yield* turn.agent.stream({ session: turn.session, prompt: COMPACT_COMMAND }).pipe(
    Effect.flatMap((result) =>
      harnessUIStream({
        stream: result.fullStream,
        provider: turn.provider,
        secrets: turn.secrets,
        onRaw: () => Effect.void,
        onCompaction: (output) =>
          Schema.decodeUnknown(HarnessCompactionSummary)(output).pipe(
            Effect.flatMap((decoded) => Ref.set(summary, Option.some(decoded))),
          ),
        onTodos: () => Effect.void,
      }).pipe(Stream.runDrain),
    ),
    Effect.timeout(COMPACTION_SUMMARIZE_TIMEOUT),
    Effect.as(Option.none<AgentCompactionAbandonReason>()),
    Effect.catchTags({
      TimeoutException: () =>
        Effect.succeed(Option.some<AgentCompactionAbandonReason>("timed_out")),
      AiGenerationError: (error) =>
        Effect.logWarning("The agent could not compact its context", {
          conversationId,
          cause: error.cause._tag,
        }).pipe(Effect.as(Option.some<AgentCompactionAbandonReason>("summarizer_failed"))),
    }),
  );

  if (Option.isSome(failed)) return yield* abandon(failed.value);

  return yield* Option.match(yield* Ref.get(summary), {
    onNone: () => abandon("summarizer_failed"),
    onSome: ({ summary: text, tokensBefore }) =>
      completeCompactionEvent({
        systemEventId,
        startedAtMs: pending.value.createdAt.getTime(),
        summary: text,
        tokensBefore,
      }).pipe(
        Effect.map((completed) =>
          Option.some<CompactConversationResult>(
            completed
              ? { outcome: "compacted", tokensBefore }
              : { outcome: "abandoned", reason: "checkpoint_lost", tokensBefore },
          ),
        ),
      ),
  });
}, Effect.scoped);
