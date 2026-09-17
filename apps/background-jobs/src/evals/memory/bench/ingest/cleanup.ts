import type { MemoryBenchScratch } from "#evals/memory/bench/ingest/scratch";
import { MeilisearchService } from "@reintersect/effect/services";
import { Effect } from "effect";

export const deleteMemoryBenchIndexDocuments = Effect.fn("evals.memory.bench.deleteIndexDocuments")(
  function* (organizationId: string) {
    const meilisearch = yield* MeilisearchService;

    const memories = yield* meilisearch.memories.deleteDocuments({
      filter: `orgId = "${organizationId}"`,
    });
    const entities = yield* meilisearch.entities.deleteDocuments({
      filter: `orgId = "${organizationId}"`,
    });

    yield* meilisearch.waitForTask(memories.taskUid);
    yield* meilisearch.waitForTask(entities.taskUid);
  },
);

export interface CleanupMemoryBenchCaseOptions {
  readonly scratch: MemoryBenchScratch;
}

export const cleanupMemoryBenchCase = Effect.fn("evals.memory.bench.cleanupCase")(function* ({
  scratch,
}: CleanupMemoryBenchCaseOptions) {
  yield* deleteMemoryBenchIndexDocuments(scratch.organizationId);
});
