import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { CONNECT_RECEIVING_PEER_STATUSES } from "@reintersect/effect/schema";
import { Array, Effect } from "effect";
import { IMPORTED_SHARED_CHANNEL_GROUP } from "#stories/access/gateOf";

export const STORY_PARTICIPANTS_MAX = 8;

export interface RefreshStoryParticipantsOptions {
  readonly organizationId: string;
  readonly storyIds: ReadonlyArray<string>;
  readonly sourceKeys: ReadonlyArray<string>;
}

export const refreshStoryParticipants = Effect.fn("stories.participants.refresh")(function* ({
  organizationId,
  storyIds,
  sourceKeys,
}: RefreshStoryParticipantsOptions) {
  const db = yield* PrismaService;

  const stories = Array.dedupe(storyIds);
  const keys = Array.dedupe(sourceKeys);

  if (!(Array.isNonEmptyReadonlyArray(stories) || Array.isNonEmptyReadonlyArray(keys))) return 0;

  const receiving = [...CONNECT_RECEIVING_PEER_STATUSES];
  const sharedCircles = yield* db.team.findMany({
    where: { orgId: organizationId, chatImportGroups: { some: IMPORTED_SHARED_CHANNEL_GROUP } },
    select: { id: true },
  });
  const sharedCircleIds = Array.map(sharedCircles, ({ id }) => id);
  const refreshed = yield* db.$executeRaw(Prisma.sql`
    WITH target AS (
      SELECT story."id" AS "storyId"
      FROM "Story" story
      WHERE story."organizationId" = ${organizationId}
        AND (
          story."id" = ANY(${[...stories]}::text[])
          OR EXISTS (
            SELECT 1 FROM "StorySource" touched
            WHERE touched."storyId" = story."id"
              AND touched."organizationId" = ${organizationId}
              AND touched."sourceKey" = ANY(${[...keys]}::text[])
          )
        )
    ),
    activity AS (
      SELECT src."storyId", participant."memberId", MAX(unit."lastActivityAt") AS "activeAt"
      FROM "StorySource" src
      JOIN target ON target."storyId" = src."storyId"
      JOIN "Story" story ON story."id" = src."storyId"
      JOIN "StoryUnit" unit
        ON unit."organizationId" = src."organizationId" AND unit."sourceKey" = src."sourceKey"
      CROSS JOIN LATERAL unnest(unit."participantIds") AS participant("memberId")
      JOIN "member" person
        ON person."id" = participant."memberId"
        AND person."organizationId" = src."organizationId"
        AND person."deactivated" = false
      WHERE src."state" = 'active'
        AND (
          (
            src."gateKind" = 'story'
            AND (
              story."audienceKind" <> 'circle'
              OR EXISTS (
                SELECT 1 FROM "Team" circle
                WHERE circle."id" = story."audienceTeamId"
                  AND circle."external" = false
                  AND NOT (circle."id" = ANY(${sharedCircleIds}::text[]))
                  AND NOT EXISTS (
                    SELECT 1 FROM "TeamConnectionPeer" peer
                    WHERE peer."teamId" = circle."id"
                      AND peer."status"::text = ANY(${receiving}::text[])
                  )
              )
            )
          )
          OR (
            story."audienceKind" = 'circle'
            AND src."gateKind" = 'circle'
            AND src."gateTeamId" = story."audienceTeamId"
          )
          OR (
            story."audienceKind" = 'agentChat'
            AND src."gateKind" = 'agentChat'
            AND src."gateAgentConversationId" = story."audienceAgentConversationId"
          )
          OR (
            story."audienceKind" = 'pair'
            AND src."gateKind" = 'pair'
            AND (
              (src."gatePairAId" = story."audiencePairAId" AND src."gatePairBId" = story."audiencePairBId")
              OR (src."gatePairAId" = story."audiencePairBId" AND src."gatePairBId" = story."audiencePairAId")
            )
          )
          OR (
            story."audienceKind" = 'member'
            AND src."gateKind" = 'member'
            AND src."gateMemberId" = story."audienceMemberId"
          )
        )
      GROUP BY src."storyId", participant."memberId"
    ),
    ranked AS (
      SELECT
        "storyId",
        "memberId",
        ROW_NUMBER() OVER (
          PARTITION BY "storyId" ORDER BY "activeAt" DESC, "memberId" ASC
        ) AS "rank"
      FROM activity
    ),
    picked AS (
      SELECT
        target."storyId",
        COALESCE(
          array_agg(ranked."memberId" ORDER BY ranked."rank")
            FILTER (WHERE ranked."memberId" IS NOT NULL),
          ARRAY[]::text[]
        ) AS "memberIds"
      FROM target
      LEFT JOIN ranked
        ON ranked."storyId" = target."storyId" AND ranked."rank" <= ${STORY_PARTICIPANTS_MAX}
      GROUP BY target."storyId"
    )
    UPDATE "Story" story
    SET "participantMemberIds" = picked."memberIds", "updatedAt" = (now() AT TIME ZONE 'UTC')
    FROM picked
    WHERE story."id" = picked."storyId"
      AND story."participantMemberIds" IS DISTINCT FROM picked."memberIds"
  `);

  yield* Effect.annotateCurrentSpan({
    "stories.participants.stories": stories.length,
    "stories.participants.source_keys": keys.length,
    "stories.participants.refreshed": refreshed,
  });

  return refreshed;
});
