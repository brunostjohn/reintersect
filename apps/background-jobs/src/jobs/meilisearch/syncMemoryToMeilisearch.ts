import { MeilisearchService } from "@reintersect/effect/services";
import { Array, Effect, Option } from "effect";
import { SyncMemoryToMeilisearchDefinition } from "#jobDefinitions/meilisearch/syncMemoryToMeilisearch";
import { implementJob } from "#lib/jobs/index";
import { loadEntityDocuments, loadEntityKeysForMemory } from "./entityDocuments";
import { loadMemoryDocument } from "./memoryDocuments";

const syncEntityDocuments = Effect.fn("SyncMemoryToMeilisearchJob.entities")(function* (
  memoryId: string,
) {
  const meilisearch = yield* MeilisearchService;

  const keys = yield* loadEntityKeysForMemory(memoryId);
  const { documents, deadIds } = yield* loadEntityDocuments(keys);
  const tasks = [
    ...(Array.isNonEmptyReadonlyArray(documents)
      ? [meilisearch.entities.addDocuments([...documents])]
      : []),
    ...(Array.isNonEmptyReadonlyArray(deadIds)
      ? [meilisearch.entities.deleteDocuments([...deadIds])]
      : []),
  ];

  yield* Effect.forEach(tasks, (task) =>
    Effect.flatMap(task, ({ taskUid }) => meilisearch.waitForTask(taskUid)),
  );
});

export const syncMemoryToMeilisearch = Effect.fn("SyncMemoryToMeilisearchJob.run")(function* ({
  memoryId,
}: {
  memoryId: string;
}) {
  const meilisearch = yield* MeilisearchService;

  const document = yield* loadMemoryDocument(memoryId);

  const task = yield* Option.match(document, {
    onNone: () => meilisearch.memories.deleteDocument(memoryId),
    onSome: (memory) => meilisearch.memories.addDocument(memory),
  });
  yield* meilisearch.waitForTask(task.taskUid);
  yield* syncEntityDocuments(memoryId);
});

export const SyncMemoryToMeilisearch = implementJob(SyncMemoryToMeilisearchDefinition, {
  run: syncMemoryToMeilisearch,
});
