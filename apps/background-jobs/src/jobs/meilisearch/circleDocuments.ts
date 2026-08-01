import type { Prisma } from "@reintersect/database";
import { PrismaService } from "@reintersect/database";
import { S3Service } from "@reintersect/effect/services";
import { Array, Effect, Option } from "effect";
import { getNextReindexCursor, getReindexWhere, REINDEX_PAGE_SIZE } from "./reindexPage";

const CIRCLE_SEARCH_SELECT = {
  description: true,
  emoji: true,
  id: true,
  image: true,
  name: true,
  orgId: true,
  slug: true,
} as const;

type SearchCircle = Prisma.TeamGetPayload<{ select: typeof CIRCLE_SEARCH_SELECT }>;

const buildCircleDocument = Effect.fn("meilisearch.buildCircleDocument")(function* (
  circle: SearchCircle,
) {
  const { getFileIfKey } = yield* S3Service;

  const image = yield* getFileIfKey({ key: circle.image });
  return {
    id: circle.id,
    name: circle.name,
    description: circle.description,
    emoji: circle.emoji,
    slug: circle.slug,
    image,
    orgId: circle.orgId,
  };
});

export const loadCircleDocument = Effect.fn("meilisearch.loadCircleDocument")(function* (
  teamId: string,
) {
  const db = yield* PrismaService;

  const team = yield* db.team
    .findUnique({ where: { id: teamId }, select: CIRCLE_SEARCH_SELECT })
    .pipe(Effect.map(Option.fromNullable));

  return yield* Option.match(team, {
    onNone: () => Effect.succeed(Option.none()),
    onSome: (circle) => buildCircleDocument(circle).pipe(Effect.map(Option.some)),
  });
});

export const loadCircleDocumentsPage = Effect.fn("meilisearch.loadCircleDocumentsPage")(function* (
  cursor: Option.Option<string>,
) {
  const db = yield* PrismaService;

  const circles = yield* db.team.findMany({
    orderBy: { id: "asc" },
    select: CIRCLE_SEARCH_SELECT,
    take: REINDEX_PAGE_SIZE,
    where: getReindexWhere(cursor),
  });
  const documents = yield* Effect.forEach(circles, buildCircleDocument);

  return {
    documents,
    nextCursor: getNextReindexCursor(circles),
    skipped: [],
  };
});

export const loadLiveCircleDocumentIds = Effect.fn("meilisearch.loadLiveCircleDocumentIds")(
  function* (documentIds: ReadonlyArray<string>) {
    const db = yield* PrismaService;

    const circles = yield* db.team.findMany({
      select: { id: true },
      where: { id: { in: Array.fromIterable(documentIds) } },
    });
    return Array.map(circles, ({ id }) => id);
  },
);
