import type {
  MemoryExtractionCounters,
  MemoryExtractionOutcome,
} from "#memory/conversationExtraction";
import type { AgentMemoryParameters } from "./memory";
import type { BackfillOutcome, ProcessBackfillOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { Clock, Effect, Option, Schema } from "effect";
import { extractConversationMemoriesOnce } from "#memory/conversationExtraction";
import { mirrorDecisionMemory } from "#memory/decisionMirror";
import { extractPostMemoriesOnce } from "#memory/postExtraction";
import { MEMORY_EXTRACTION_DELAY_MS } from "#memory/scheduling";
import { BackfillInvalidRequest } from "./types";

const CheckpointSchema = Schema.Struct({
  attachmentsWaited: Schema.optionalWith(Schema.Boolean, { default: () => false }),
  notBefore: Schema.optionalWith(Schema.Number, { default: () => 0 }),
  added: Schema.optionalWith(Schema.Number, { default: () => 0 }),
  blockedByForget: Schema.optionalWith(Schema.Number, { default: () => 0 }),
  droppedInvalid: Schema.optionalWith(Schema.Number, { default: () => 0 }),
  droppedSecret: Schema.optionalWith(Schema.Number, { default: () => 0 }),
  skippedDuplicate: Schema.optionalWith(Schema.Number, { default: () => 0 }),
  superseded: Schema.optionalWith(Schema.Number, { default: () => 0 }),
});

interface ProcessMemoryOptions extends Omit<ProcessBackfillOptions, "parameters"> {
  readonly parameters: AgentMemoryParameters;
}

const addCounters = (left: MemoryExtractionCounters, right: MemoryExtractionCounters) => ({
  added: left.added + right.added,
  blockedByForget: left.blockedByForget + right.blockedByForget,
  droppedInvalid: left.droppedInvalid + right.droppedInvalid,
  droppedSecret: left.droppedSecret + right.droppedSecret,
  skippedDuplicate: left.skippedDuplicate + right.skippedDuplicate,
  superseded: left.superseded + right.superseded,
});

export const processAgentMemory = Effect.fn("backfill.memory.process")(function* (
  options: ProcessMemoryOptions,
) {
  const db = yield* PrismaService;

  const { target, cutoff, scope } = options;
  const organizationId = scope.kind === "all" ? undefined : { in: [...scope.workspaceIds] };
  const checkpoint = yield* Schema.decodeUnknown(CheckpointSchema, { onExcessProperty: "error" })(
    options.checkpoint ?? {},
  );
  const now = yield* Clock.currentTimeMillis;

  if (checkpoint.notBefore > now) {
    return { status: "pending", checkpoint } satisfies BackfillOutcome;
  }
  if (target.kind === "decision") {
    const decision = yield* db.teamMessageBoardPostDecision
      .findFirst({
        where: {
          id: target.id,
          createdAt: { lte: cutoff },
          post: { team: { orgId: organizationId } },
        },
        select: { postId: true },
      })
      .pipe(Effect.map(Option.fromNullable));

    if (Option.isNone(decision))
      return { status: "skipped", reason: "source_unavailable" } satisfies BackfillOutcome;

    const result = yield* mirrorDecisionMemory({
      decisionId: target.id,
      postId: decision.value.postId,
    });

    return result.status === "skipped"
      ? result
      : ({
          status: "succeeded",
          metrics: { ...result.metrics, decisions: 1 },
        } satisfies BackfillOutcome);
  }

  const outcome = yield* Effect.gen(function* () {
    if (target.kind === "conversation") {
      const found = yield* db.memberAgentConversation.findFirst({
        where: { id: target.id, organizationId, createdAt: { lte: cutoff }, deletedAt: null },
        select: { id: true },
      });

      if (found === null) return Option.none<MemoryExtractionOutcome>();

      return Option.some(
        yield* extractConversationMemoriesOnce({
          conversationId: target.id,
          cutoff,
          attachmentsWaited: checkpoint.attachmentsWaited,
          routing: "openrouter",
        }),
      );
    }
    if (target.kind === "post" && options.parameters.includePosts) {
      const found = yield* db.teamMessageBoardPost.findFirst({
        where: { id: target.id, createdAt: { lte: cutoff }, team: { orgId: organizationId } },
        select: { id: true },
      });

      if (found === null) return Option.none<MemoryExtractionOutcome>();

      return Option.some(
        yield* extractPostMemoriesOnce({
          postId: target.id,
          cutoff,
          attachmentsWaited: checkpoint.attachmentsWaited,
        }),
      );
    }

    return yield* new BackfillInvalidRequest({ message: "Unsupported agent memory target." });
  }).pipe(
    Effect.flatMap(
      Option.match({
        onNone: () =>
          Effect.succeed<MemoryExtractionOutcome>({
            counters: checkpoint,
            eventsRemain: false,
            skipped: "source_unavailable",
          }),
        onSome: Effect.succeed,
      }),
    ),
  );

  if (outcome.skipped !== undefined) {
    return { status: "skipped", reason: outcome.skipped } satisfies BackfillOutcome;
  }

  const counters = addCounters(checkpoint, outcome.counters);

  if (outcome.eventsRemain) {
    return {
      status: "pending",
      checkpoint: {
        ...counters,
        attachmentsWaited: Option.exists(
          Option.fromNullable(outcome.pending),
          (reason) => checkpoint.attachmentsWaited || reason === "attachments_pending",
        ),
        notBefore: outcome.pending === undefined ? 0 : now + MEMORY_EXTRACTION_DELAY_MS,
      },
    } satisfies BackfillOutcome;
  }

  return {
    status: "succeeded",
    metrics: {
      ...counters,
      conversations: target.kind === "conversation" ? 1 : 0,
      posts: target.kind === "post" ? 1 : 0,
    },
  } satisfies BackfillOutcome;
});
