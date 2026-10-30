import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Clock, Effect, Option, Schema } from "effect";
import { PERSON_ACTOR_KINDS } from "#stories/units/authors";
import { CODING_SESSION_SPLIT_CHARS, cleanCodingPrompt } from "#stories/units/codingPrompts";
import { storyActivitySince } from "./contract.ts";

const CODING_PROMPT_HEAD_CHARS = 2000;

const BOT_AUTHOR = Prisma.sql`EXISTS (
  SELECT 1 FROM "ChatImportPerson" bot WHERE bot."actorId" = author."id" AND bot."isBot"
)`;

const RefreshedActivitySchema = Schema.Array(
  Schema.Struct({ days: Schema.Number, changed: Schema.Number, removed: Schema.Number }),
);

const CodingPromptRowsSchema = Schema.Array(
  Schema.Struct({ sourceId: Schema.String, at: Schema.DateFromSelf, head: Schema.String }),
);

const writtenCodingPrompts = Effect.fn("stories.activity.codingPrompts")(function* (
  storyId: string,
  since: Prisma.Sql,
) {
  const db = yield* PrismaService;

  const raw = yield* db.$queryRaw(Prisma.sql`
    SELECT prompt."sourceId", prompt."at", prompt."head"
    FROM (
      SELECT
        held."id" AS "sourceId",
        event."observedAt" AS "at",
        left(event."text", ${CODING_PROMPT_HEAD_CHARS}) AS "head",
        COALESCE(
          lag(event."seq") OVER turn = event."seq" - 1
            AND lag(length(event."text")) OVER turn >= ${CODING_SESSION_SPLIT_CHARS},
          false
        ) AS "splitTail"
      FROM "StorySource" held
      JOIN "AgentCodingSessionEvent" event ON event."sessionId" = held."codingSessionId"
      WHERE held."storyId" = ${storyId}
        AND held."state" = 'active'
        AND held."kind" = 'codingSession'
        AND event."role" = 'person'
        AND event."observedAt" >= ${since}
      WINDOW turn AS (PARTITION BY held."id" ORDER BY event."seq")
    ) AS prompt
    WHERE NOT prompt."splitTail"
  `);
  const rows = yield* Schema.decodeUnknown(CodingPromptRowsSchema)(raw).pipe(Effect.orDie);

  return Array.filterMap(rows, ({ sourceId, at, head }) =>
    Option.map(cleanCodingPrompt(head), () => ({ sourceId, atMs: at.getTime() })),
  );
});

export const refreshStoryActivityDays = Effect.fn("stories.activity.refresh")(function* (
  storyId: string,
) {
  const db = yield* PrismaService;

  const sinceMs = storyActivitySince(yield* Clock.currentTimeMillis);
  const since = Prisma.sql`${new Date(sinceMs).toISOString()}::timestamp(3)`;
  const people = [...PERSON_ACTOR_KINDS];
  const prompts = yield* writtenCodingPrompts(storyId, since);
  const raw = yield* db.$queryRaw(Prisma.sql`
    WITH held AS (
      SELECT
        src."id", src."storyId", src."kind", src."postId", src."callId",
        src."agentConversationId", src."codingSessionId", src."dmMemberAId", src."dmMemberBId",
        src."occurredAt", src."lastActivityAt", src."gateKind", src."gateKey", src."gateTeamId",
        src."gateAgentConversationId", src."gatePairAId", src."gatePairBId", src."gateMemberId"
      FROM "StorySource" src
      WHERE src."storyId" = ${storyId} AND src."state" = 'active'
    ),
    activity AS (
      SELECT held."id" AS "sourceId", post."createdAt" AS "at"
      FROM held
      JOIN "TeamMessageBoardPost" post ON post."id" = held."postId"
      JOIN "Actor" author ON author."id" = post."authorId"
      WHERE held."kind" = 'conversation'
        AND post."fromChat" = false
        AND author."kind"::text = ANY(${people}::text[])
        AND NOT ${BOT_AUTHOR}
        AND post."createdAt" >= ${since}
      UNION ALL
      SELECT held."id", reply."createdAt"
      FROM held
      JOIN "TeamMessageBoardPostComment" reply ON reply."postId" = held."postId"
      JOIN "Actor" author ON author."id" = reply."authorId"
      WHERE held."kind" = 'conversation'
        AND reply."internal" = false
        AND reply."uploadStaged" = false
        AND author."kind"::text = ANY(${people}::text[])
        AND NOT ${BOT_AUTHOR}
        AND reply."createdAt" >= ${since}
      UNION ALL
      SELECT held."id", COALESCE(meeting."startedAt", meeting."createdAt")
      FROM held
      JOIN "Call" meeting ON meeting."id" = held."callId"
      WHERE held."kind" = 'call'
        AND COALESCE(meeting."startedAt", meeting."createdAt") >= ${since}
      UNION ALL
      SELECT held."id", dm."createdAt"
      FROM held
      JOIN "MemberChatMessage" dm
        ON (dm."fromMemberId" = held."dmMemberAId" AND dm."toMemberId" = held."dmMemberBId")
        OR (dm."fromMemberId" = held."dmMemberBId" AND dm."toMemberId" = held."dmMemberAId")
      WHERE held."kind" = 'dmWindow'
        AND dm."kind" = 'message'
        AND dm."uploadStaged" = false
        AND dm."createdAt" BETWEEN held."occurredAt" AND held."lastActivityAt"
        AND dm."createdAt" >= ${since}
        AND NOT EXISTS (
          SELECT 1
          FROM "StructuringTombstone" tomb
          WHERE tomb."kind" = 'dmMessage' AND tomb."entityId" = dm."id"
        )
      UNION ALL
      SELECT held."id", answer."createdAt"
      FROM held
      JOIN "MemberAgentConversation" chat
        ON chat."id" = held."agentConversationId" AND chat."deletedAt" IS NULL
      JOIN "MemberAgentConversationAssistantMessage" answer ON answer."conversationId" = chat."id"
      WHERE held."kind" = 'agentChat'
        AND answer."completedAt" IS NOT NULL
        AND answer."createdAt" >= ${since}
      UNION ALL
      SELECT prompt."sourceId", to_timestamp(prompt."atMs" / 1000.0) AT TIME ZONE 'UTC'
      FROM jsonb_to_recordset(${JSON.stringify(prompts)}::jsonb)
        AS prompt("sourceId" text, "atMs" double precision)
    ),
    counted AS (
      SELECT
        held."storyId",
        activity."at"::date AS "day",
        held."gateKey",
        (array_agg(held."gateKind"))[1] AS "gateKind",
        (array_agg(held."gateTeamId"))[1] AS "gateTeamId",
        (array_agg(held."gateAgentConversationId"))[1] AS "gateAgentConversationId",
        (array_agg(held."gatePairAId"))[1] AS "gatePairAId",
        (array_agg(held."gatePairBId"))[1] AS "gatePairBId",
        (array_agg(held."gateMemberId"))[1] AS "gateMemberId",
        COUNT(*)::int AS "count"
      FROM activity
      JOIN held ON held."id" = activity."sourceId"
      GROUP BY held."storyId", activity."at"::date, held."gateKey"
    ),
    upserted AS (
      INSERT INTO "StoryActivityDay" (
        "id", "storyId", "day", "gateKind", "gateKey", "gateTeamId", "gateAgentConversationId",
        "gatePairAId", "gatePairBId", "gateMemberId", "count"
      )
      SELECT
        md5(counted."storyId" || ':' || counted."day"::text || ':' || counted."gateKey"),
        counted."storyId", counted."day", counted."gateKind", counted."gateKey",
        counted."gateTeamId", counted."gateAgentConversationId", counted."gatePairAId",
        counted."gatePairBId", counted."gateMemberId", counted."count"
      FROM counted
      ON CONFLICT ("storyId", "day", "gateKey") DO UPDATE SET
        "gateKind" = EXCLUDED."gateKind",
        "gateTeamId" = EXCLUDED."gateTeamId",
        "gateAgentConversationId" = EXCLUDED."gateAgentConversationId",
        "gatePairAId" = EXCLUDED."gatePairAId",
        "gatePairBId" = EXCLUDED."gatePairBId",
        "gateMemberId" = EXCLUDED."gateMemberId",
        "count" = EXCLUDED."count"
      WHERE (
        "StoryActivityDay"."gateKind", "StoryActivityDay"."gateTeamId",
        "StoryActivityDay"."gateAgentConversationId", "StoryActivityDay"."gatePairAId",
        "StoryActivityDay"."gatePairBId", "StoryActivityDay"."gateMemberId",
        "StoryActivityDay"."count"
      ) IS DISTINCT FROM (
        EXCLUDED."gateKind", EXCLUDED."gateTeamId", EXCLUDED."gateAgentConversationId",
        EXCLUDED."gatePairAId", EXCLUDED."gatePairBId", EXCLUDED."gateMemberId",
        EXCLUDED."count"
      )
      RETURNING 1
    ),
    removed AS (
      DELETE FROM "StoryActivityDay" stale
      WHERE stale."storyId" = ${storyId}
        AND NOT EXISTS (
          SELECT 1
          FROM counted
          WHERE counted."day" = stale."day" AND counted."gateKey" = stale."gateKey"
        )
      RETURNING 1
    )
    SELECT
      (SELECT COUNT(*) FROM counted)::int AS "days",
      (SELECT COUNT(*) FROM upserted)::int AS "changed",
      (SELECT COUNT(*) FROM removed)::int AS "removed"
  `);
  const refreshed = yield* Schema.decodeUnknown(RefreshedActivitySchema)(raw).pipe(Effect.orDie);
  const counts = Option.getOrElse(Array.head(refreshed), () => ({
    days: 0,
    changed: 0,
    removed: 0,
  }));

  yield* Effect.annotateCurrentSpan({
    "story.id": storyId,
    "stories.activity.days": counts.days,
    "stories.activity.changed": counts.changed,
    "stories.activity.removed": counts.removed,
  });

  return counts;
});
