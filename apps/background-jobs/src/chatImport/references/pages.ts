import type {
  ReferencesPage,
  ReferencesPageQuery,
  SourcedReferencesPageQuery,
} from "#chatImport/references/types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Either, Match, Option, pipe } from "effect";
import { PUBLISHED_COMMENT, PUBLISHED_DM } from "#lib/publishedMessages";

interface KeyedRow {
  readonly id: string;
}

const afterCursor = (cursor: string | undefined) =>
  cursor === undefined ? {} : { id: { gt: cursor } };

const nextCursor = (rows: ReadonlyArray<KeyedRow>, pageSize: number) =>
  pipe(
    Array.last(rows),
    Option.filter(() => rows.length >= pageSize),
    Option.map(({ id }) => id),
  );

const loadCircleReferencesPage = Effect.fn("chatImport.references.circlePage")(function* ({
  importId,
  cursor,
  pageSize,
}: ReferencesPageQuery) {
  const db = yield* PrismaService;

  const rows = yield* db.chatArchiveMessage.findMany({
    where: { importId, comment: { is: PUBLISHED_COMMENT }, ...afterCursor(cursor) },
    orderBy: { id: "asc" },
    take: pageSize,
    select: { id: true, comment: { select: { id: true, postId: true } } },
  });
  const [unfiled, filed] = Array.partitionMap(
    Array.filterMap(rows, ({ comment }) => Option.fromNullable(comment)),
    ({ id, postId }) => Either.fromNullable(postId, () => id),
  );

  return {
    messageIds: unfiled,
    postIds: Array.dedupe(filed),
    next: nextCursor(rows, pageSize),
  } satisfies ReferencesPage;
});

const loadDmReferencesPage = Effect.fn("chatImport.references.dmPage")(function* ({
  importId,
  cursor,
  pageSize,
}: ReferencesPageQuery) {
  const db = yield* PrismaService;

  const rows = yield* db.chatImportDirectMessage.findMany({
    where: {
      importId,
      materializedMessage: { is: { ...PUBLISHED_DM, kind: "message" } },
      ...afterCursor(cursor),
    },
    orderBy: { id: "asc" },
    take: pageSize,
    select: { id: true, materializedMessageId: true },
  });

  return {
    messageIds: Array.filterMap(rows, ({ materializedMessageId }) =>
      Option.fromNullable(materializedMessageId),
    ),
    postIds: Array.empty<string>(),
    next: nextCursor(rows, pageSize),
  } satisfies ReferencesPage;
});

export const loadReferencesPage = ({ source, ...query }: SourcedReferencesPageQuery) =>
  Match.value(source).pipe(
    Match.when("circle", () => loadCircleReferencesPage(query)),
    Match.when("dm", () => loadDmReferencesPage(query)),
    Match.exhaustive,
  );
