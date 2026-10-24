import type { EntitiesIndexDocument } from "@reintersect/effect/types";
import type { EntityDocumentKey } from "./entityDocuments";
import { isDeepStrictEqual } from "node:util";
import { MeilisearchService } from "@reintersect/effect/services";
import { Array, Effect, HashMap, Option, pipe, Schema } from "effect";
import { SyncMemoriesToMeilisearchDefinition } from "#jobDefinitions/meilisearch/syncMemoriesToMeilisearch";
import { implementJob } from "#lib/jobs/index";
import {
  entityDocumentId,
  loadEntityDocuments,
  loadEntityKeysForMemories,
} from "./entityDocuments";
import { loadMemoryDocuments } from "./memoryDocuments";

const ENTITY_COMPARE_QUERY_SIZE = 500;

const syncEntityDocuments = Effect.fn("SyncMemoriesToMeilisearchJob.entities")(function* (
  memoryIds: ReadonlyArray<string>,
  previousKeys: ReadonlyArray<EntityDocumentKey>,
) {
  const meilisearch = yield* MeilisearchService;

  const currentKeys = yield* loadEntityKeysForMemories(memoryIds);
  const keys = pipe(
    [...currentKeys, ...previousKeys],
    Array.map((key) => ({ id: entityDocumentId(key), key })),
    Array.dedupeWith((left, right) => left.id === right.id),
    Array.map(({ key }) => key),
  );
  const { documents, deadIds } = yield* loadEntityDocuments(keys);
  const indexed = Array.isNonEmptyReadonlyArray(documents)
    ? (yield* meilisearch.multiSearch<EntitiesIndexDocument>({
        queries: Array.map(Array.chunksOf(documents, ENTITY_COMPARE_QUERY_SIZE), (chunk) => ({
          indexUid: "entities",
          q: "",
          filter: `id IN ${JSON.stringify(Array.map(chunk, ({ id }) => id))}`,
          limit: chunk.length,
          attributesToRetrieve: Object.keys(documents[0]),
        })),
      })).results.flatMap(({ hits }) => hits)
    : [];
  const indexedById = HashMap.fromIterable(Array.map(indexed, (hit) => [hit.id, hit] as const));
  const changed = Array.filter(
    documents,
    (document) =>
      !Option.exists(HashMap.get(indexedById, document.id), (previous) =>
        isDeepStrictEqual(previous, document),
      ),
  );
  yield* Effect.annotateCurrentSpan({
    "search.entity_documents.checked": documents.length,
    "search.entity_documents.changed": changed.length,
    "search.entity_documents.deleted": deadIds.length,
  });

  const tasks = [
    ...(Array.isNonEmptyReadonlyArray(changed)
      ? [meilisearch.entities.addDocuments([...changed])]
      : []),
    ...(Array.isNonEmptyReadonlyArray(deadIds)
      ? [meilisearch.entities.deleteDocuments([...deadIds])]
      : []),
  ];

  yield* Effect.forEach(
    tasks,
    (task) => Effect.flatMap(task, ({ taskUid }) => meilisearch.waitForTask(taskUid)),
    { discard: true },
  );
});

export const syncMemoriesToMeilisearch = Effect.fn("SyncMemoriesToMeilisearchJob.run")(function* ({
  memoryIds,
}: {
  memoryIds: ReadonlyArray<string>;
}) {
  const meilisearch = yield* MeilisearchService;

  const ids = Array.dedupe(memoryIds);

  if (ids.length === 0) return;

  yield* Effect.annotateCurrentSpan("search.memory_documents.batch_size", ids.length);

  const previous = yield* meilisearch.multiSearch({
    queries: [
      {
        indexUid: "memories",
        q: "",
        filter: `id IN ${JSON.stringify(ids)}`,
        limit: ids.length,
        attributesToRetrieve: ["id", "orgId", "scopeKey", "entities"],
      },
    ],
  });
  const previousRows = yield* Schema.decodeUnknown(
    Schema.Array(
      Schema.Struct({
        orgId: Schema.String,
        scopeKey: Schema.String,
        entities: Schema.optionalWith(Schema.Array(Schema.String), { default: () => [] }),
      }),
    ),
  )(previous.results.flatMap(({ hits }) => hits));
  const previousKeys = previousRows.flatMap(({ orgId, scopeKey, entities }) =>
    entities.map((normalizedName) => ({ organizationId: orgId, scopeKey, normalizedName })),
  );

  yield* syncEntityDocuments(ids, previousKeys);

  const { documents, absentIds } = yield* loadMemoryDocuments(ids);
  yield* Effect.annotateCurrentSpan({
    "search.memory_documents.written": documents.length,
    "search.memory_documents.deleted": absentIds.length,
  });

  const tasks = [
    ...(Array.isNonEmptyReadonlyArray(documents)
      ? [meilisearch.memories.addDocuments([...documents])]
      : []),
    ...(Array.isNonEmptyReadonlyArray(absentIds)
      ? [meilisearch.memories.deleteDocuments([...absentIds])]
      : []),
  ];

  yield* Effect.forEach(
    tasks,
    (task) => Effect.flatMap(task, ({ taskUid }) => meilisearch.waitForTask(taskUid)),
    { discard: true },
  );
});

export const SyncMemoriesToMeilisearch = implementJob(SyncMemoriesToMeilisearchDefinition, {
  run: syncMemoriesToMeilisearch,
});
