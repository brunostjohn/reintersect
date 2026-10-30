import type { SlackMemoryWindow } from "#memory/chatArchiveWindow";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, Match, Schema } from "effect";
import {
  CHAT_IMPORT_MEMORY_MAX_UNITS,
  CHAT_IMPORT_MEMORY_MESSAGE_MAX_CHARS,
  CHAT_IMPORT_MEMORY_MESSAGE_OVERHEAD_CHARS,
  CHAT_IMPORT_MEMORY_PART_CHARS,
} from "#chatImport/constants";

const WindowBoundSchema = Schema.Struct({ at: Schema.Number, id: Schema.String });

const SlackMemoryWindowSchema = Schema.Struct({
  day: Schema.String,
  part: Schema.Number,
  from: WindowBoundSchema,
  through: WindowBoundSchema,
  privateSource: Schema.Boolean,
  sourceChannelId: Schema.String,
  teamId: Schema.String,
});

const UNIT_FIELDS = { key: Schema.String, at: Schema.Number };

export const SlackMemoryUnitSchema = Schema.Union(
  Schema.Struct({ kind: Schema.Literal("post"), ...UNIT_FIELDS, postId: Schema.String }),
  Schema.Struct({
    kind: Schema.Literal("window"),
    ...UNIT_FIELDS,
    window: SlackMemoryWindowSchema,
  }),
  Schema.Struct({ kind: Schema.Literal("chat"), ...UNIT_FIELDS, window: SlackMemoryWindowSchema }),
);

export type SlackMemoryUnit = typeof SlackMemoryUnitSchema.Type;

const DAY_UNIT_FIELDS = {
  ...UNIT_FIELDS,
  day: Schema.String,
  part: Schema.Number,
  privateSource: Schema.Boolean,
  sourceChannelId: Schema.String,
  teamId: Schema.String,
  fromAt: Schema.Number,
  fromId: Schema.String,
  throughAt: Schema.Number,
  throughId: Schema.String,
};

const PlannedUnitRows = Schema.Array(
  Schema.Union(
    Schema.Struct({ kind: Schema.Literal("post"), ...UNIT_FIELDS }),
    Schema.Struct({ kind: Schema.Literal("window"), ...DAY_UNIT_FIELDS }),
    Schema.Struct({ kind: Schema.Literal("chat"), ...DAY_UNIT_FIELDS }),
  ),
);

type PlannedDayRow = Schema.Struct.Type<typeof DAY_UNIT_FIELDS>;

const dayWindow = (row: PlannedDayRow): SlackMemoryWindow => ({
  day: row.day,
  part: row.part,
  from: { at: row.fromAt, id: row.fromId },
  through: { at: row.throughAt, id: row.throughId },
  privateSource: row.privateSource,
  sourceChannelId: row.sourceChannelId,
  teamId: row.teamId,
});

const MESSAGE_COST = Prisma.sql`
  least(char_length(m."plainText"), ${CHAT_IMPORT_MEMORY_MESSAGE_MAX_CHARS}::int)
    + ${CHAT_IMPORT_MEMORY_MESSAGE_OVERHEAD_CHARS}::int
`;

const PART_OF_DAY = Prisma.sql`
  ((sum("cost") OVER "inDay" - "cost") / ${CHAT_IMPORT_MEMORY_PART_CHARS}::int)::int
`;

const DAY_UNIT_COLUMNS = Prisma.sql`
  "teamId", "sourceChannelId", "day", "part",
  max("createdAt") AS "at", bool_or("privateSource") AS "privateSource",
  (array_agg("createdAt" ORDER BY "createdAt", "id"))[1] AS "fromAt",
  (array_agg("id" ORDER BY "createdAt", "id"))[1] AS "fromId",
  (array_agg("createdAt" ORDER BY "createdAt" DESC, "id" DESC))[1] AS "throughAt",
  (array_agg("id" ORDER BY "createdAt" DESC, "id" DESC))[1] AS "throughId"
`;

export const planChatImportMemory = Effect.fn("chatImport.planMemory")(function* (
  importId: string,
) {
  const db = yield* PrismaService;

  const rows = yield* db
    .$queryRaw(
      Prisma.sql`
        WITH "loose" AS (
          SELECT m."id", m."teamId", m."sourceChannelId", m."createdAt",
            to_char(m."createdAt", 'YYYY-MM-DD') AS "day",
            COALESCE(channel."isPrivate", true) AS "privateSource",
            ${MESSAGE_COST} AS "cost"
          FROM "ChatArchiveMessage" m
          JOIN "ChatImportPerson" author ON author."id" = m."authorId"
          LEFT JOIN "ChatImportChannel" channel
            ON channel."importId" = m."importId" AND channel."sourceChannelId" = m."sourceChannelId"
          WHERE m."importId" = ${importId}
            AND m."promotedAt" IS NULL
            AND m."materializedAt" IS NULL
            AND NOT m."outsideWindow"
            AND m."plainText" <> ''
            AND NOT author."isBot"
            AND NOT EXISTS (
              SELECT 1 FROM "ChatArchiveMessage" parent
              WHERE parent."importId" = m."importId"
                AND parent."sourceChannelId" = m."sourceChannelId"
                AND COALESCE(parent."sourceThreadId", parent."sourceMessageId") = m."sourceThreadId"
                AND parent."kind" = 'threadParent'
                AND parent."postId" IS NOT NULL
            )
        ),
        "chat" AS (
          SELECT m."id", m."teamId", m."sourceChannelId", m."createdAt",
            to_char(m."createdAt", 'YYYY-MM-DD') AS "day",
            COALESCE(channel."isPrivate", true) AS "privateSource",
            ${MESSAGE_COST} AS "cost"
          FROM "ChatArchiveMessage" m
          JOIN "ChatImportPerson" author ON author."id" = m."authorId"
          JOIN "CircleStreamEntry" entry ON entry."messageId" = m."commentId"
          LEFT JOIN "ChatImportChannel" channel
            ON channel."importId" = m."importId" AND channel."sourceChannelId" = m."sourceChannelId"
          WHERE m."importId" = ${importId}
            AND m."materializedAt" IS NOT NULL
            AND NOT m."outsideWindow"
            AND m."plainText" <> ''
            AND NOT author."isBot"
        ),
        "looseParts" AS (
          SELECT *, ${PART_OF_DAY} AS "part"
          FROM "loose"
          WINDOW "inDay" AS (
            PARTITION BY "teamId", "sourceChannelId", "day" ORDER BY "createdAt", "id"
          )
        ),
        "chatParts" AS (
          SELECT *, ${PART_OF_DAY} AS "part"
          FROM "chat"
          WINDOW "inDay" AS (
            PARTITION BY "teamId", "sourceChannelId", "day" ORDER BY "createdAt", "id"
          )
        ),
        "dayUnits" AS (
          SELECT 'window' AS "kind", ${DAY_UNIT_COLUMNS}
          FROM "looseParts"
          GROUP BY "teamId", "sourceChannelId", "day", "part"
          UNION ALL
          SELECT 'chat', ${DAY_UNIT_COLUMNS}
          FROM "chatParts"
          GROUP BY "teamId", "sourceChannelId", "day", "part"
        ),
        "units" AS (
          SELECT "kind",
            CASE WHEN "kind" = 'chat' THEN 'chat:' ELSE '' END
              || "teamId" || ':' || "sourceChannelId" || ':' || "day"
              || CASE WHEN "part" = 0 THEN '' ELSE ':' || "part" END AS "key",
            "at", "day", "part", "privateSource", "sourceChannelId", "teamId",
            "fromAt", "fromId", "throughAt", "throughId"
          FROM "dayUnits"
          UNION ALL
          SELECT 'post', "postId", "createdAt", NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL
          FROM "ChatArchiveMessage"
          WHERE "importId" = ${importId} AND "postId" IS NOT NULL
        )
        SELECT "kind", "key", round(extract(epoch FROM "at") * 1000)::float8 AS "at", "day",
          "part", "privateSource", "sourceChannelId", "teamId",
          round(extract(epoch FROM "fromAt") * 1000)::float8 AS "fromAt", "fromId",
          round(extract(epoch FROM "throughAt") * 1000)::float8 AS "throughAt", "throughId"
        FROM "units"
        ORDER BY "at" DESC, "key" COLLATE "C"
        LIMIT ${CHAT_IMPORT_MEMORY_MAX_UNITS + 1}
      `,
    )
    .pipe(Effect.flatMap(Schema.decodeUnknown(PlannedUnitRows)));
  const units = Array.map(Array.take(rows, CHAT_IMPORT_MEMORY_MAX_UNITS), (row) =>
    Match.value(row).pipe(
      Match.discriminatorsExhaustive("kind")({
        post: ({ at, key }): SlackMemoryUnit => ({ kind: "post", key, at, postId: key }),
        window: (day): SlackMemoryUnit => ({
          kind: "window",
          key: day.key,
          at: day.at,
          window: dayWindow(day),
        }),
        chat: (day): SlackMemoryUnit => ({
          kind: "chat",
          key: day.key,
          at: day.at,
          window: dayWindow(day),
        }),
      }),
    ),
  );
  const capped = rows.length > units.length;

  yield* Effect.annotateCurrentSpan({
    "slack_import.id": importId,
    "slack_import.memory_plan_capped": capped,
    "slack_import.memory_plan_units": units.length,
  });

  return {
    capped,
    posts: Array.filter(units, ({ kind }) => kind === "post").length,
    units,
    windows: Array.filter(units, ({ kind }) => kind !== "post").length,
  };
});
