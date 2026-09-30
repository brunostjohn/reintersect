import { PrismaService } from "@reintersect/database";
import { CALL_DOCUMENT_ID_PREFIX } from "@reintersect/effect/services";
import { callChatMessageId } from "@reintersect/effect/types";
import { Array, Effect, HashSet, Option, pipe, String } from "effect";
import { callsEnabled } from "#calls/flag";
import { buildCallDocuments } from "./callDocuments";
import { CALL_TRANSCRIPT_SELECT, INDEXABLE_CALL_WHERE } from "./callTranscriptDocuments";
import { getReindexWhere } from "./reindexPage";

export const REINDEX_CALLS_JOB_ID = "reindex-calls-in-meilisearch";

export const CALL_REINDEX_PAGE_SIZE = 20;

const CALL_SCOPED_PREFIXES = [
  CALL_DOCUMENT_ID_PREFIX.call,
  CALL_DOCUMENT_ID_PREFIX.summary,
  CALL_DOCUMENT_ID_PREFIX.turn,
];

export const makeCallDocumentsPageLoader = Effect.fn("meilisearch.callDocumentsPageLoader")(
  function* () {
    const indexingEnabled = yield* Effect.cachedFunction((organizationId: string) =>
      callsEnabled({ organizationId }),
    );

    return Effect.fn("meilisearch.loadCallDocumentsPage")(function* (
      cursor: Option.Option<string>,
    ) {
      const db = yield* PrismaService;

      const calls = yield* db.call.findMany({
        orderBy: { id: "asc" },
        select: CALL_TRANSCRIPT_SELECT,
        take: CALL_REINDEX_PAGE_SIZE,
        where: { ...getReindexWhere(cursor), ...INDEXABLE_CALL_WHERE },
      });
      const enabled = yield* Effect.filter(calls, ({ organizationId }) =>
        indexingEnabled(organizationId),
      );
      const built = yield* Effect.forEach(enabled, buildCallDocuments);

      return {
        documents: Array.flatMap(built, ({ documents }) => documents),
        nextCursor: pipe(
          Array.last(calls),
          Option.filter(() => calls.length === CALL_REINDEX_PAGE_SIZE),
          Option.map(({ id }) => id),
        ),
        skipped: [],
      };
    });
  },
);

const callIdOfDocument = (documentId: string) =>
  pipe(
    Array.findFirst(CALL_SCOPED_PREFIXES, (prefix) => documentId.startsWith(prefix)),
    Option.map((prefix) => Array.headNonEmpty(String.split(documentId.slice(prefix.length), "_"))),
  );

export const loadLiveCallDocumentIds = Effect.fn("meilisearch.loadLiveCallDocumentIds")(function* (
  documentIds: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  const chatMessages = yield* db.callChatMessage.findMany({
    select: { callId: true },
    where: { id: { in: Array.dedupe(Array.filterMap(documentIds, callChatMessageId)) } },
  });
  const callIds = Array.dedupe([
    ...Array.filterMap(documentIds, callIdOfDocument),
    ...Array.map(chatMessages, ({ callId }) => callId),
  ]);

  if (callIds.length === 0) return Array.empty<string>();

  const calls = yield* db.call.findMany({
    select: CALL_TRANSCRIPT_SELECT,
    where: { ...INDEXABLE_CALL_WHERE, id: { in: callIds } },
  });
  const built = yield* Effect.forEach(calls, buildCallDocuments);
  const live = HashSet.fromIterable(
    Array.flatMap(built, ({ documents }) => Array.map(documents, ({ id }) => id)),
  );

  return Array.filter(documentIds, (id) => HashSet.has(live, id));
});
