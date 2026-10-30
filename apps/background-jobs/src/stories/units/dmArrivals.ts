import type { StoryUnitFeedCursor, StoryUnitPageOptions } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Effect, Option, Schema } from "effect";

const DmArrivalRowsSchema = Schema.Array(
  Schema.Struct({
    id: Schema.String,
    fromMemberId: Schema.String,
    toMemberId: Schema.String,
    createdAt: Schema.DateFromSelf,
    arrivedAt: Schema.DateFromSelf,
  }),
);

const msTimestamp = (at: number) =>
  Prisma.sql`to_timestamp(${at}::double precision / 1000.0) AT TIME ZONE 'UTC'`;

const arrivedSince = (arrivedAt: Prisma.Sql, after: Option.Option<StoryUnitFeedCursor>) =>
  Option.match(after, {
    onNone: () => Prisma.empty,
    onSome: ({ at, id }) => Prisma.sql`
      AND ${arrivedAt} >= ${msTimestamp(at)}
      AND (${arrivedAt} > ${msTimestamp(at)} OR message."id" > ${id})
    `,
  });

const liveArrivals = ({ organizationId, after, limit }: StoryUnitPageOptions) => Prisma.sql`
  SELECT
    message."id", message."fromMemberId", message."toMemberId", message."createdAt",
    message."createdAt" AS "arrivedAt"
  FROM "MemberChatMessage" AS message
  JOIN "member" AS sender ON sender."id" = message."fromMemberId"
  LEFT JOIN "ChatImportDirectMessage" AS imported
    ON imported."materializedMessageId" = message."id"
  WHERE sender."organizationId" = ${organizationId}
    AND message."kind"::text = 'message'
    AND message."uploadStaged" = false
    AND (imported."materializedAt" IS NULL OR imported."materializedAt" <= message."createdAt")
    ${arrivedSince(Prisma.sql`message."createdAt"`, after)}
  ORDER BY message."createdAt", message."id"
  LIMIT ${limit}
`;

const importedArrivals = ({ organizationId, after, limit }: StoryUnitPageOptions) => Prisma.sql`
  SELECT
    message."id", message."fromMemberId", message."toMemberId", message."createdAt",
    imported."materializedAt" AS "arrivedAt"
  FROM "ChatImport" AS origin
  JOIN "ChatImportDirectMessage" AS imported ON imported."importId" = origin."id"
  JOIN "MemberChatMessage" AS message ON message."id" = imported."materializedMessageId"
  WHERE origin."organizationId" = ${organizationId}
    AND message."kind"::text = 'message'
    AND message."uploadStaged" = false
    AND imported."materializedAt" > message."createdAt"
    ${arrivedSince(Prisma.sql`imported."materializedAt"`, after)}
  ORDER BY imported."materializedAt", message."id"
  LIMIT ${limit}
`;

export const dmArrivalPage = Effect.fn("stories.units.dmArrivalPage")(function* (
  options: StoryUnitPageOptions,
) {
  const db = yield* PrismaService;

  return yield* db
    .$queryRaw(Prisma.sql`
      SELECT arrived.*
      FROM (
        (${liveArrivals(options)})
        UNION ALL
        (${importedArrivals(options)})
      ) AS arrived
      ORDER BY arrived."arrivedAt", arrived."id"
      LIMIT ${options.limit}
    `)
    .pipe(
      Effect.flatMap((raw) => Schema.decodeUnknown(DmArrivalRowsSchema)(raw).pipe(Effect.orDie)),
    );
});
