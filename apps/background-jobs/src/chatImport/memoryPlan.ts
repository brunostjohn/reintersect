import type { SlackMemoryWindow } from "#memory/chatArchiveWindow";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, Match, Schema } from "effect";
import {
  CHAT_IMPORT_MEMORY_MAX_UNITS,
  CHAT_IMPORT_MEMORY_MIN_MESSAGES,
} from "#chatImport/constants";

export type SlackMemoryUnit =
  | { readonly kind: "post"; readonly key: string; readonly at: number; readonly postId: string }
  | {
      readonly kind: "window";
      readonly key: string;
      readonly at: number;
      readonly window: SlackMemoryWindow;
    }
  | {
      readonly kind: "chat";
      readonly key: string;
      readonly at: number;
      readonly window: SlackMemoryWindow;
    };

const DAY_UNIT_FIELDS = {
  key: Schema.String,
  at: Schema.Number,
  day: Schema.String,
  privateSource: Schema.Boolean,
  sourceChannelId: Schema.String,
  teamId: Schema.String,
};

const PlannedUnitRows = Schema.Array(
  Schema.Union(
    Schema.Struct({ kind: Schema.Literal("post"), key: Schema.String, at: Schema.Number }),
    Schema.Struct({ kind: Schema.Literal("window"), ...DAY_UNIT_FIELDS }),
    Schema.Struct({ kind: Schema.Literal("chat"), ...DAY_UNIT_FIELDS }),
  ),
);

export const planChatImportMemory = Effect.fn("chatImport.planMemory")(function* (
  importId: string,
) {
  const db = yield* PrismaService;

  const rows = yield* db
    .$queryRaw(
      Prisma.sql`
        WITH "loose" AS (
          SELECT m."teamId", m."sourceChannelId", m."createdAt",
            to_char(m."createdAt", 'YYYY-MM-DD') AS "day",
            COALESCE(channel."isPrivate", true) AS "privateSource"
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
          SELECT m."teamId", m."sourceChannelId", m."createdAt",
            to_char(m."createdAt", 'YYYY-MM-DD') AS "day",
            COALESCE(channel."isPrivate", true) AS "privateSource"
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
        "units" AS (
          SELECT 'window' AS "kind",
            "teamId" || ':' || "sourceChannelId" || ':' || "day" AS "key",
            max("createdAt") AS "at", "day", bool_or("privateSource") AS "privateSource",
            "sourceChannelId", "teamId"
          FROM "loose"
          GROUP BY "teamId", "sourceChannelId", "day"
          HAVING count(*) >= ${CHAT_IMPORT_MEMORY_MIN_MESSAGES}
          UNION ALL
          SELECT 'chat',
            'chat:' || "teamId" || ':' || "sourceChannelId" || ':' || "day",
            max("createdAt"), "day", bool_or("privateSource"), "sourceChannelId", "teamId"
          FROM "chat"
          GROUP BY "teamId", "sourceChannelId", "day"
          HAVING count(*) >= ${CHAT_IMPORT_MEMORY_MIN_MESSAGES}
          UNION ALL
          SELECT 'post', "postId", "createdAt", NULL, NULL, NULL, NULL
          FROM "ChatArchiveMessage"
          WHERE "importId" = ${importId} AND "postId" IS NOT NULL
        )
        SELECT "kind", "key", round(extract(epoch FROM "at") * 1000)::float8 AS "at", "day",
          "privateSource", "sourceChannelId", "teamId"
        FROM "units"
        ORDER BY "at" DESC, "key" COLLATE "C"
        LIMIT ${CHAT_IMPORT_MEMORY_MAX_UNITS + 1}
      `,
    )
    .pipe(Effect.flatMap(Schema.decodeUnknown(PlannedUnitRows)));
  const units = Array.map(Array.take(rows, CHAT_IMPORT_MEMORY_MAX_UNITS), (row) =>
    Match.value(row).pipe(
      Match.discriminatorsExhaustive("kind")({
        post: ({ at, key }): SlackMemoryUnit => ({
          kind: "post",
          key,
          at,
          postId: key,
        }),
        window: ({ at, day, key, privateSource, sourceChannelId, teamId }): SlackMemoryUnit => ({
          kind: "window",
          key,
          at,
          window: { day, privateSource, sourceChannelId, teamId },
        }),
        chat: ({ at, day, key, privateSource, sourceChannelId, teamId }): SlackMemoryUnit => ({
          kind: "chat",
          key,
          at,
          window: { day, privateSource, sourceChannelId, teamId },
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
