import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, Schema } from "effect";
import { StoryScheduling } from "#stories/scheduling";
import { STORY_SWEEP_FEED_VERSIONS, STORY_SWEEP_FEEDS } from "./types.ts";

const DueOrganizationsSchema = Schema.Array(Schema.Struct({ organizationId: Schema.String }));

const FEED_VERSIONS = Array.map(STORY_SWEEP_FEEDS, (feed) => STORY_SWEEP_FEED_VERSIONS[feed]);

export const fanOutStorySweep = Effect.gen(function* () {
  const db = yield* PrismaService;
  const scheduling = yield* StoryScheduling;

  const rows = yield* db
    .$queryRaw(Prisma.sql`
      WITH seen AS NOT MATERIALIZED (
        SELECT
          swept."organizationId",
          swept."feed",
          to_timestamp((swept."cursor"->>'at')::double precision / 1000.0) AT TIME ZONE 'UTC'
            AS "at",
          swept."cursor"->>'id' AS "id",
          swept."cursor"->'version' AS "version"
        FROM "StoryUnitCursor" AS swept
      )
      SELECT workspace."id" AS "organizationId"
      FROM "organization" AS workspace
      WHERE EXISTS (
          SELECT 1
          FROM unnest(${[...STORY_SWEEP_FEEDS]}::text[], ${FEED_VERSIONS}::int[])
            AS feed("name", "version")
          WHERE NOT EXISTS (
            SELECT 1
            FROM seen
            WHERE seen."organizationId" = workspace."id"
              AND seen."feed" = feed."name"
              AND seen."version" = to_jsonb(feed."version")
          )
        )
        OR EXISTS (
          SELECT 1
          FROM seen
          JOIN "Team" AS circle ON circle."orgId" = seen."organizationId"
          JOIN "ConversationCard" AS card ON card."teamId" = circle."id"
          WHERE seen."organizationId" = workspace."id"
            AND seen."feed" = 'conversation'
            AND card."updatedAt" >= seen."at"
            AND (card."updatedAt" > seen."at" OR card."id" > seen."id")
        )
        OR EXISTS (
          SELECT 1
          FROM seen
          JOIN "Call" AS meeting ON meeting."organizationId" = seen."organizationId"
          WHERE seen."organizationId" = workspace."id"
            AND seen."feed" = 'call'
            AND meeting."updatedAt" >= seen."at"
            AND (meeting."updatedAt" > seen."at" OR meeting."id" > seen."id")
        )
        OR EXISTS (
          SELECT 1
          FROM seen
          JOIN "member" AS sender ON sender."organizationId" = seen."organizationId"
          JOIN "MemberChatMessage" AS dm ON dm."fromMemberId" = sender."id"
          WHERE seen."organizationId" = workspace."id"
            AND seen."feed" = 'dmWindow'
            AND dm."uploadStaged" = false
            AND dm."createdAt" >= seen."at"
            AND (dm."createdAt" > seen."at" OR dm."id" > seen."id")
        )
        OR EXISTS (
          SELECT 1
          FROM seen
          JOIN "ChatImportDirectMessage" AS imported ON imported."materializedAt" >= seen."at"
          JOIN "ChatImport" AS origin
            ON origin."id" = imported."importId"
            AND origin."organizationId" = seen."organizationId"
          JOIN "MemberChatMessage" AS dm ON dm."id" = imported."materializedMessageId"
          WHERE seen."organizationId" = workspace."id"
            AND seen."feed" = 'dmWindow'
            AND dm."uploadStaged" = false
            AND (imported."materializedAt" > seen."at" OR dm."id" > seen."id")
        )
        OR EXISTS (
          SELECT 1
          FROM seen
          JOIN "member" AS holder ON holder."organizationId" = seen."organizationId"
          JOIN "MemberAgentConversation" AS chat ON chat."memberId" = holder."id"
          WHERE seen."organizationId" = workspace."id"
            AND seen."feed" = 'agentChat'
            AND chat."parentId" IS NULL
            AND chat."lastMessageAt" >= seen."at"
            AND (chat."lastMessageAt" > seen."at" OR chat."id" > seen."id")
        )
        OR EXISTS (
          SELECT 1
          FROM seen
          JOIN "member" AS holder ON holder."organizationId" = seen."organizationId"
          JOIN "MemberAgentConversation" AS chat ON chat."memberId" = holder."id"
          WHERE seen."organizationId" = workspace."id"
            AND seen."feed" = 'agentChatDeleted'
            AND chat."parentId" IS NULL
            AND chat."deletedAt" >= seen."at"
            AND (chat."deletedAt" > seen."at" OR chat."id" > seen."id")
        )
        OR EXISTS (
          SELECT 1
          FROM seen
          JOIN "AgentCodingSession" AS coding ON coding."organizationId" = seen."organizationId"
          WHERE seen."organizationId" = workspace."id"
            AND seen."feed" = 'codingSession'
            AND coding."updatedAt" >= seen."at"
            AND (coding."updatedAt" > seen."at" OR coding."id" > seen."id")
        )
        OR EXISTS (
          SELECT 1
          FROM seen
          JOIN "StructuringTombstone" AS tomb ON tomb."organizationId" = seen."organizationId"
          WHERE seen."organizationId" = workspace."id"
            AND seen."feed" = 'tombstone'
            AND tomb."deletedAt" >= seen."at"
            AND (tomb."deletedAt" > seen."at" OR tomb."id" > seen."id")
        )
      ORDER BY workspace."id"
    `)
    .pipe(
      Effect.flatMap((raw) => Schema.decodeUnknown(DueOrganizationsSchema)(raw).pipe(Effect.orDie)),
    );

  yield* scheduling.sweepOrganizations(Array.map(rows, ({ organizationId }) => organizationId));
  yield* Effect.annotateCurrentSpan({ "stories.sweep.organizations": rows.length });
});
