import type { ViewVisibility } from "./viewVisibility";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { ConnectViewItemNotFoundError } from "@reintersect/effect/errors";
import { Array, Effect, Match, Option, Schema, String } from "effect";
import { DbError } from "#errors/index";
import {
  aroundWindow,
  directionalWindow,
  headWindow,
  type ViewWindowDirection,
  ViewWindowRequest,
} from "./viewWindow";

const pageFailure = () => new DbError({ message: "Failed to load the shared conversations" });

const ActivityRowsSchema = Schema.Array(
  Schema.Struct({
    id: Schema.String,
    lastActivityMs: Schema.Number,
    replyCount: Schema.Number,
    openingId: Schema.NullOr(Schema.String),
  }),
);

type ActivityRow = (typeof ActivityRowsSchema.Type)[number];

interface ActivityKey {
  readonly lastActivityMs: number;
  readonly id: string;
}

const CURSOR_SEPARATOR = ".";

export const encodeActivityCursor = ({ lastActivityMs, id }: ActivityRow) =>
  `${lastActivityMs}${CURSOR_SEPARATOR}${id}`;

const activityKey = (cursor: string) => {
  const [lastActivityMs, ...id] = String.split(cursor, CURSOR_SEPARATOR);

  return { lastActivityMs: Number(lastActivityMs), id: Array.join(id, CURSOR_SEPARATOR) };
};

const NEWEST_FIRST = Prisma.sql`ORDER BY "lastActivityMs" DESC, "id" DESC`;

const OLDEST_FIRST = Prisma.sql`ORDER BY "lastActivityMs" ASC, "id" ASC`;

const createdUntilSql = (column: Prisma.Sql, until: Option.Option<Date>) =>
  Option.match(until, {
    onNone: () => Prisma.empty,
    onSome: (date) => Prisma.sql`AND ${column} <= ${date}`,
  });

const activitySql = ({ teamId, until }: ViewVisibility) => Prisma.sql`
  SELECT
    p."id",
    (EXTRACT(EPOCH FROM GREATEST(
      p."createdAt",
      COALESCE(messages."latest", replies."latest", p."createdAt")
    )) * 1000)::float8 AS "lastActivityMs",
    CASE
      WHEN p."fromChat" THEN GREATEST(COALESCE(messages."count", 0) - 1, 0)
      ELSE COALESCE(replies."count", 0)
    END AS "replyCount",
    messages."openingId" AS "openingId"
  FROM "TeamMessageBoardPost" p
  JOIN "Actor" a ON a."id" = p."authorId"
  LEFT JOIN LATERAL (
    SELECT MAX(c."createdAt") AS "latest", COUNT(*)::int AS "count"
    FROM "TeamMessageBoardPostComment" c
    JOIN "TeamMessageBoardPostEvent" e ON e."replyId" = c."id" AND e."kind" = 'reply'
    JOIN "Actor" ca ON ca."id" = c."authorId"
    LEFT JOIN "TeamMessageBoardPostComment" parent ON parent."id" = c."repliesToId"
    LEFT JOIN "Actor" pa ON pa."id" = parent."authorId"
    WHERE c."postId" = p."id" AND c."internal" = false AND COALESCE(parent."internal", false) = false
      AND ca."kind" <> 'agent' AND COALESCE(pa."kind"::text, '') <> 'agent'
      ${createdUntilSql(Prisma.sql`c."createdAt"`, until)}
  ) replies ON NOT p."fromChat"
  LEFT JOIN LATERAL (
    SELECT
      MAX(c."createdAt") AS "latest",
      COUNT(*)::int AS "count",
      (ARRAY_AGG(c."id" ORDER BY c."createdAt" ASC, c."id" ASC))[1] AS "openingId"
    FROM "TeamMessageBoardPostComment" c
    JOIN "CircleStreamEntry" s ON s."messageId" = c."id"
    JOIN "Actor" ca ON ca."id" = c."authorId"
    WHERE c."postId" = p."id" AND c."internal" = false
      AND ca."kind" NOT IN ('app', 'agent', 'imported')
      ${createdUntilSql(Prisma.sql`c."createdAt"`, until)}
  ) messages ON p."fromChat"
  WHERE p."teamId" = ${teamId} AND p."appStreamId" IS NULL AND p."mergedIntoPostId" IS NULL
    AND (a."kind" NOT IN ('app', 'agent') OR (p."fromChat" AND messages."count" > 0))
    ${createdUntilSql(Prisma.sql`p."createdAt"`, until)}
`;

interface ActivityQueryOptions {
  readonly visibility: ViewVisibility;
  readonly where: Prisma.Sql;
  readonly orderBy: Prisma.Sql;
  readonly take: number;
}

const queryActivity = Effect.fn("connect.view.activity")(function* ({
  visibility,
  where,
  orderBy,
  take,
}: ActivityQueryOptions) {
  const db = yield* PrismaService;

  const rows = yield* db
    .$queryRaw(
      Prisma.sql`
        WITH activity AS (${activitySql(visibility)})
        SELECT "id", "lastActivityMs", "replyCount", "openingId" FROM activity
        ${where}
        ${orderBy}
        LIMIT ${take}::int
      `,
    )
    .pipe(Effect.mapError(pageFailure));

  return yield* Schema.decodeUnknown(ActivityRowsSchema)(rows).pipe(Effect.orDie);
});

interface ActivitySideOptions {
  readonly visibility: ViewVisibility;
  readonly key: ActivityKey;
  readonly direction: ViewWindowDirection;
  readonly take: number;
}

const activitySide = ({ visibility, key, direction, take }: ActivitySideOptions) =>
  Match.value(direction).pipe(
    Match.when("forward", () =>
      queryActivity({
        visibility,
        where: Prisma.sql`WHERE ("lastActivityMs", "id") < (${key.lastActivityMs}::float8, ${key.id})`,
        orderBy: NEWEST_FIRST,
        take,
      }),
    ),
    Match.when("backward", () =>
      queryActivity({
        visibility,
        where: Prisma.sql`WHERE ("lastActivityMs", "id") > (${key.lastActivityMs}::float8, ${key.id})`,
        orderBy: OLDEST_FIRST,
        take,
      }),
    ),
    Match.exhaustive,
  );

interface ActivityAroundOptions {
  readonly visibility: ViewVisibility;
  readonly postId: string;
  readonly limit: number;
}

const activityAround = Effect.fn("connect.view.activityAround")(function* ({
  visibility,
  postId,
  limit,
}: ActivityAroundOptions) {
  const anchor = yield* queryActivity({
    visibility,
    where: Prisma.sql`WHERE "id" = ${postId}`,
    orderBy: NEWEST_FIRST,
    take: 1,
  }).pipe(
    Effect.flatMap((rows) => Array.head(rows)),
    Effect.catchTag("NoSuchElementException", () =>
      Effect.fail(new ConnectViewItemNotFoundError({ kind: "conversation" })),
    ),
  );

  const [previous, next] = yield* Effect.all(
    [
      activitySide({ visibility, key: anchor, direction: "backward", take: limit }),
      activitySide({ visibility, key: anchor, direction: "forward", take: limit }),
    ],
    { concurrency: 2 },
  );

  return aroundWindow({ anchor, previous, next, limit });
});

export interface LoadActivityWindowOptions {
  readonly visibility: ViewVisibility;
  readonly request: ViewWindowRequest;
  readonly limit: number;
}

export const loadActivityWindow = ({ visibility, request, limit }: LoadActivityWindowOptions) =>
  ViewWindowRequest.$match(request, {
    Head: () =>
      Effect.map(
        queryActivity({ visibility, where: Prisma.empty, orderBy: NEWEST_FIRST, take: limit + 1 }),
        (rows) => headWindow({ rows, limit }),
      ),
    From: ({ cursor, direction }) =>
      Effect.map(
        activitySide({ visibility, key: activityKey(cursor), direction, take: limit + 1 }),
        (rows) => directionalWindow({ rows, limit, direction }),
      ),
    Around: ({ id }) => activityAround({ visibility, postId: id, limit }),
  });
