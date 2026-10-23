import type { EntityDocumentKey } from "./entityDocuments";
import { isDeepStrictEqual } from "node:util";
import { MeilisearchService } from "@reintersect/effect/services";
import { Array, Effect, Option, pipe, Schema } from "effect";
import { SyncMemoryToMeilisearchDefinition } from "#jobDefinitions/meilisearch/syncMemoryToMeilisearch";
import { implementJob } from "#lib/jobs/index";
import { entityDocumentId, loadEntityDocuments, loadEntityKeysForMemory } from "./entityDocuments";
import { loadMemoryDocument } from "./memoryDocuments";

const syncEntityDocuments = Effect.fn("SyncMemoryToMeilisearchJob.entities")(function* (
  memoryId: string,
  previousKeys: ReadonlyArray<EntityDocumentKey>,
) {
  const meilisearch = yield* MeilisearchService;

  const currentKeys = yield* loadEntityKeysForMemory(memoryId);
  const keys = pipe(
    [...currentKeys, ...previousKeys],
    Array.dedupeWith((left, right) => entityDocumentId(left) === entityDocumentId(right)),
  );
  const { documents, deadIds } = yield* loadEntityDocuments(keys);
  const indexed =
    documents.length === 0
      ? []
      : (yield* meilisearch.multiSearch({
          queries: [
            {
              indexUid: "entities",
              q: "",
              filter: `id IN ${JSON.stringify(documents.map(({ id }) => id))}`,
              limit: documents.length,
              attributesToRetrieve: Object.keys(documents[0] ?? {}),
            },
          ],
        })).results.flatMap(({ hits }) => hits);
  const changed = Array.filter(
    documents,
    (document) => !indexed.some((previous) => isDeepStrictEqual(previous, document)),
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

  const previous = yield* meilisearch.multiSearch({
    queries: [
      {
        indexUid: "memories",
        q: "",
        filter: `id = ${JSON.stringify(memoryId)}`,
        limit: 1,
        attributesToRetrieve: ["orgId", "scopeKey", "entities"],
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
  const document = yield* loadMemoryDocument(memoryId);

  yield* syncEntityDocuments(memoryId, previousKeys);

  const task = yield* Option.match(document, {
    onNone: () => meilisearch.memories.deleteDocument(memoryId),
    onSome: (memory) => meilisearch.memories.addDocument(memory),
  });
  yield* meilisearch.waitForTask(task.taskUid);
});

export const SyncMemoryToMeilisearch = implementJob(SyncMemoryToMeilisearchDefinition, {
  run: syncMemoryToMeilisearch,
});
