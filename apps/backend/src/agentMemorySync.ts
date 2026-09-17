import {
  BackgroundJobs,
  MEMORY_POST_EXTRACTION_JOB_OPTIONS,
  memoryPostDeduplication,
} from "@reintersect/background-jobs";
import { TransactionService } from "@reintersect/effect/clientServices";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import { Array, Effect, HashSet, pipe, Record } from "effect";

export const schedulePostMemoryExtraction = Effect.fn("agentMemory.schedulePostExtraction")(
  function* (postId: string) {
    const schedule = yield* BackgroundJobs;

    yield* schedule("extract-post-memories", {
      payload: { postId },
      ...MEMORY_POST_EXTRACTION_JOB_OPTIONS,
      deduplication: memoryPostDeduplication(postId),
    }).pipe(
      Effect.catchAll((error) =>
        Effect.logError("Failed to schedule circle memory extraction", { cause: error, postId }),
      ),
    );
  },
);

export interface ScheduleReplyMemoryRetractionOptions {
  readonly commentId: string;
  readonly organizationId: string;
  readonly replyIds: ReadonlyArray<string>;
}

export const scheduleReplyMemoryRetraction = Effect.fn("agentMemory.scheduleReplyRetraction")(
  function* ({ commentId, organizationId, replyIds }: ScheduleReplyMemoryRetractionOptions) {
    const schedule = yield* BackgroundJobs;
    const tx = yield* TransactionService;

    const sourced = yield* tx.run(
      builder.agentMemoryProvenance.where("replyId", "IN", Array.fromIterable(replyIds)),
    );

    if (Array.isEmptyReadonlyArray(sourced)) return;

    const provenance = yield* tx.run(
      builder.agentMemoryProvenance.where(
        "memoryId",
        "IN",
        pipe(
          sourced,
          Array.map(({ memoryId }) => memoryId),
          Array.dedupe,
        ),
      ),
    );
    const removedReplies = HashSet.fromIterable(replyIds);
    const memoryIds = pipe(
      provenance,
      Array.groupBy(({ memoryId }) => memoryId),
      Record.filter((rows) =>
        rows.every(({ replyId }) => replyId !== null && HashSet.has(removedReplies, replyId)),
      ),
      Record.keys,
    );

    if (Array.isEmptyReadonlyArray(memoryIds)) return;

    yield* defer(
      schedule("retract-memories", {
        payload: { organizationId, memoryIds },
        deduplication: { id: `memory-retract:${commentId}` },
      }),
    );
  },
);
