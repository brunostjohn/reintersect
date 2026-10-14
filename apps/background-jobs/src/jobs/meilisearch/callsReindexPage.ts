import { PrismaService } from "@reintersect/database";
import { CALL_DOCUMENT_ID_PREFIX } from "@reintersect/effect/services";
import {
  callChatMessageId,
  callMirrorDocumentId,
  callMirrorIdOfDocument,
} from "@reintersect/effect/types";
import { Array, Effect, HashSet, Option, pipe, String } from "effect";
import { callsEnabled } from "#calls/flag";
import { buildCallDocuments } from "./callDocuments";
import { buildCallMirrorDocument, CALL_MIRROR_DOCUMENT_SELECT } from "./callMirrorDocuments";
import {
  CALL_TRANSCRIPT_SELECT,
  circleCallTranscriptRow,
  INDEXABLE_CALL_WHERE,
} from "./callTranscriptDocuments";
import { getReindexWhere } from "./reindexPage";

export const REINDEX_CALLS_JOB_ID = "reindex-calls-in-meilisearch";

export const CALL_REINDEX_PAGE_SIZE = 20;

const MIRROR_CURSOR_PREFIX = "mirror:";

const CALL_SCOPED_PREFIXES = [
  CALL_DOCUMENT_ID_PREFIX.call,
  CALL_DOCUMENT_ID_PREFIX.summary,
  CALL_DOCUMENT_ID_PREFIX.turn,
];

const fullPageCursor = (rows: ReadonlyArray<{ readonly id: string }>) =>
  pipe(
    Array.last(rows),
    Option.filter(() => rows.length === CALL_REINDEX_PAGE_SIZE),
    Option.map(({ id }) => id),
  );

const mirrorCursorOf = (cursor: Option.Option<string>) =>
  pipe(
    cursor,
    Option.filter(String.startsWith(MIRROR_CURSOR_PREFIX)),
    Option.map(String.slice(MIRROR_CURSOR_PREFIX.length)),
  );

export const makeCallDocumentsPageLoader = Effect.fn("meilisearch.callDocumentsPageLoader")(
  function* () {
    const indexingEnabled = yield* Effect.cachedFunction((organizationId: string) =>
      callsEnabled({ organizationId }),
    );

    const loadCallsPage = Effect.fn("meilisearch.loadCallDocumentsPage")(function* (
      cursor: Option.Option<string>,
    ) {
      const db = yield* PrismaService;

      const calls = yield* db.call.findMany({
        orderBy: { id: "asc" },
        select: CALL_TRANSCRIPT_SELECT,
        take: CALL_REINDEX_PAGE_SIZE,
        where: { ...getReindexWhere(cursor), ...INDEXABLE_CALL_WHERE },
      });
      const enabled = yield* Effect.filter(
        Array.filterMap(calls, circleCallTranscriptRow),
        ({ organizationId }) => indexingEnabled(organizationId),
      );
      const built = yield* Effect.forEach(enabled, buildCallDocuments);

      return {
        documents: Array.flatMap(built, ({ documents }) => documents),
        nextCursor: Option.orElse(fullPageCursor(calls), () => Option.some(MIRROR_CURSOR_PREFIX)),
        skipped: [],
      };
    });
    const loadMirrorsPage = Effect.fn("meilisearch.loadCallMirrorDocumentsPage")(function* (
      after: string,
    ) {
      const db = yield* PrismaService;

      const mirrors = yield* db.connectCallMirror.findMany({
        orderBy: { id: "asc" },
        select: CALL_MIRROR_DOCUMENT_SELECT,
        take: CALL_REINDEX_PAGE_SIZE,
        where: {
          ...getReindexWhere(Option.liftPredicate(after, String.isNonEmpty)),
          ...INDEXABLE_CALL_WHERE,
        },
      });
      const enabled = yield* Effect.filter(mirrors, ({ organizationId }) =>
        indexingEnabled(organizationId),
      );

      return {
        documents: yield* Effect.forEach(enabled, buildCallMirrorDocument),
        nextCursor: Option.map(fullPageCursor(mirrors), (id) => `${MIRROR_CURSOR_PREFIX}${id}`),
        skipped: [],
      };
    });

    return Effect.fn("meilisearch.loadCallsReindexPage")(function* (cursor: Option.Option<string>) {
      return yield* Option.match(mirrorCursorOf(cursor), {
        onNone: () => loadCallsPage(cursor),
        onSome: loadMirrorsPage,
      });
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
  const mirrorIds = Array.dedupe(Array.filterMap(documentIds, callMirrorIdOfDocument));
  const calls =
    callIds.length === 0
      ? []
      : yield* db.call.findMany({
          select: CALL_TRANSCRIPT_SELECT,
          where: { ...INDEXABLE_CALL_WHERE, id: { in: callIds } },
        });
  const mirrors =
    mirrorIds.length === 0
      ? []
      : yield* db.connectCallMirror.findMany({
          select: { id: true },
          where: { ...INDEXABLE_CALL_WHERE, id: { in: mirrorIds } },
        });
  const built = yield* Effect.forEach(
    Array.filterMap(calls, circleCallTranscriptRow),
    buildCallDocuments,
  );
  const live = HashSet.fromIterable([
    ...Array.flatMap(built, ({ documents }) => Array.map(documents, ({ id }) => id)),
    ...Array.map(mirrors, ({ id }) => callMirrorDocumentId(id)),
  ]);

  return Array.filter(documentIds, (id) => HashSet.has(live, id));
});
