import type { MemberPresenceOverride } from "@reintersect/database/generatedClient";
import { Prisma } from "@reintersect/database/generatedClient";

export const teamHeadSelect = {
  legacyLatestStreamEntryId: true,
  legacyLatestActivityId: true,
  legacyPostCount: true,
  legacyEventCount: true,
  head: {
    select: {
      latestStreamEntryId: true,
      latestActivityId: true,
      postCount: true,
      eventCount: true,
    },
  },
} satisfies Prisma.TeamSelect;

export type TeamHeadRow = Prisma.TeamGetPayload<{ select: typeof teamHeadSelect }>;

export type TeamHead = NonNullable<TeamHeadRow["head"]>;

export const teamHead = ({ head, ...legacy }: TeamHeadRow): TeamHead =>
  head ?? {
    latestStreamEntryId: legacy.legacyLatestStreamEntryId,
    latestActivityId: legacy.legacyLatestActivityId,
    postCount: legacy.legacyPostCount,
    eventCount: legacy.legacyEventCount,
  };

export const teamMemberReadStateSelect = {
  legacyChatReadEntryId: true,
  legacyLastSeenActivityId: true,
  readState: { select: { chatReadEntryId: true, lastSeenActivityId: true } },
} satisfies Prisma.TeamMemberSelect;

export type TeamMemberReadStateRow = Prisma.TeamMemberGetPayload<{
  select: typeof teamMemberReadStateSelect;
}>;

export type TeamMemberReadState = NonNullable<TeamMemberReadStateRow["readState"]>;

export const teamMemberReadState = ({
  readState,
  legacyChatReadEntryId,
  legacyLastSeenActivityId,
}: TeamMemberReadStateRow): TeamMemberReadState =>
  readState ?? {
    chatReadEntryId: legacyChatReadEntryId,
    lastSeenActivityId: legacyLastSeenActivityId,
  };

export const chatReadThroughWhere = (entryId: string) =>
  ({
    OR: [
      { readState: { is: { chatReadEntryId: { gte: entryId } } } },
      { readState: { is: null }, legacyChatReadEntryId: { gte: entryId } },
    ],
  }) satisfies Prisma.TeamMemberWhereInput;

const MEMBER_PRESENCE_FIELDS = {
  presenceOverride: true,
  presenceOverrideUntil: true,
  customStatusEmoji: true,
  customStatusText: true,
  customStatusUntil: true,
  inCallSince: true,
} satisfies Prisma.MemberPresenceSelect;

export const memberPresenceSelect = {
  legacyPresenceOverride: true,
  legacyPresenceOverrideUntil: true,
  legacyCustomStatusEmoji: true,
  legacyCustomStatusText: true,
  legacyCustomStatusUntil: true,
  legacyInCallSince: true,
  presence: { select: MEMBER_PRESENCE_FIELDS },
} satisfies Prisma.MemberSelect;

export type MemberPresenceRow = Prisma.MemberGetPayload<{ select: typeof memberPresenceSelect }>;

export type MemberPresence = NonNullable<MemberPresenceRow["presence"]>;

export const memberPresence = ({ presence, ...legacy }: MemberPresenceRow): MemberPresence =>
  presence ?? {
    presenceOverride: legacy.legacyPresenceOverride,
    presenceOverrideUntil: legacy.legacyPresenceOverrideUntil,
    customStatusEmoji: legacy.legacyCustomStatusEmoji,
    customStatusText: legacy.legacyCustomStatusText,
    customStatusUntil: legacy.legacyCustomStatusUntil,
    inCallSince: legacy.legacyInCallSince,
  };

export const presenceOverrideWhere = (override: MemberPresenceOverride) =>
  ({
    OR: [
      { presence: { is: { presenceOverride: override } } },
      { presence: { is: null }, legacyPresenceOverride: override },
    ],
  }) satisfies Prisma.MemberWhereInput;

export const ensureTeamHeadSql = (teamIds: ReadonlyArray<string>) => Prisma.sql`
  WITH locked AS (
    SELECT team."id", team."latestStreamEntryId",
      team."latestActivityId", team."postCount",
      team."eventCount", team."createdAt"
    FROM "Team" AS team
    WHERE team."id" = ANY(${[...teamIds]}::text[])
      AND NOT EXISTS (SELECT 1 FROM "TeamHead" AS head WHERE head."id" = team."id")
    ORDER BY team."id"
    FOR NO KEY UPDATE
  ),
  inserted AS (
    INSERT INTO "TeamHead" (
      "id", "latestStreamEntryId", "latestActivityId", "postCount", "eventCount", "createdAt",
      "updatedAt"
    )
    SELECT locked."id", locked."latestStreamEntryId", locked."latestActivityId", locked."postCount",
      locked."eventCount", locked."createdAt", (now() AT TIME ZONE 'UTC')
    FROM locked
    ON CONFLICT ("id") DO NOTHING
    RETURNING "id"
  )
  SELECT count(*)::int AS "created" FROM inserted`;

export const ensureTeamMemberReadStateSql = (teamMemberIds: ReadonlyArray<string>) => Prisma.sql`
  WITH locked AS (
    SELECT membership."id", membership."chatReadEntryId", membership."lastSeenActivityId",
      membership."updatedAt"
    FROM "TeamMember" AS membership
    WHERE membership."id" = ANY(${[...teamMemberIds]}::text[])
      AND NOT EXISTS (
        SELECT 1 FROM "TeamMemberReadState" AS state WHERE state."id" = membership."id"
      )
    ORDER BY membership."id"
    FOR NO KEY UPDATE
  ),
  inserted AS (
    INSERT INTO "TeamMemberReadState" ("id", "chatReadEntryId", "lastSeenActivityId", "updatedAt")
    SELECT locked."id", locked."chatReadEntryId", locked."lastSeenActivityId", locked."updatedAt"
    FROM locked
    ON CONFLICT ("id") DO NOTHING
    RETURNING "id"
  )
  SELECT count(*)::int AS "created" FROM inserted`;

export const ensureMemberPresenceSql = (memberIds: ReadonlyArray<string>) => Prisma.sql`
  WITH locked AS (
    SELECT member."id", member."presenceOverride", member."presenceOverrideUntil",
      member."customStatusEmoji", member."customStatusText", member."customStatusUntil",
      member."inCallSince", member."updatedAt"
    FROM "member" AS member
    WHERE member."id" = ANY(${[...memberIds]}::text[])
      AND NOT EXISTS (
        SELECT 1 FROM "MemberPresence" AS presence WHERE presence."id" = member."id"
      )
    ORDER BY member."id"
    FOR NO KEY UPDATE
  ),
  inserted AS (
    INSERT INTO "MemberPresence" (
      "id", "presenceOverride", "presenceOverrideUntil", "customStatusEmoji", "customStatusText",
      "customStatusUntil", "inCallSince", "updatedAt"
    )
    SELECT locked."id", locked."presenceOverride", locked."presenceOverrideUntil",
      locked."customStatusEmoji", locked."customStatusText", locked."customStatusUntil",
      locked."inCallSince", locked."updatedAt"
    FROM locked
    ON CONFLICT ("id") DO NOTHING
    RETURNING "id"
  )
  SELECT count(*)::int AS "created" FROM inserted`;

export interface AdvanceTeamHeadOptions {
  readonly teamId: string;
  readonly streamEntryId?: string;
  readonly activityId?: string;
}

export const advanceTeamHeadSql = ({ teamId, streamEntryId, activityId }: AdvanceTeamHeadOptions) =>
  Prisma.sql`
  UPDATE "TeamHead"
  SET "latestStreamEntryId" = GREATEST("latestStreamEntryId", ${streamEntryId ?? null}::text),
      "latestActivityId" = GREATEST("latestActivityId", ${activityId ?? null}::text),
      "updatedAt" = (now() AT TIME ZONE 'UTC')
  WHERE "id" = ${teamId}
    AND (
      "latestStreamEntryId" IS DISTINCT FROM GREATEST("latestStreamEntryId", ${streamEntryId ?? null}::text)
      OR "latestActivityId" IS DISTINCT FROM GREATEST("latestActivityId", ${activityId ?? null}::text)
    )`;

export interface AdvanceReadStateOptions {
  readonly teamMemberId: string;
  readonly chatReadEntryId?: string;
  readonly lastSeenActivityId?: string;
}

export const advanceReadStateSql = ({
  teamMemberId,
  chatReadEntryId,
  lastSeenActivityId,
}: AdvanceReadStateOptions) => Prisma.sql`
  UPDATE "TeamMemberReadState"
  SET "chatReadEntryId" = GREATEST("chatReadEntryId", ${chatReadEntryId ?? null}::text),
      "lastSeenActivityId" = GREATEST("lastSeenActivityId", ${lastSeenActivityId ?? null}::text),
      "updatedAt" = (now() AT TIME ZONE 'UTC')
  WHERE "id" = ${teamMemberId}
    AND (
      "chatReadEntryId" IS DISTINCT FROM GREATEST("chatReadEntryId", ${chatReadEntryId ?? null}::text)
      OR "lastSeenActivityId" IS DISTINCT FROM GREATEST("lastSeenActivityId", ${lastSeenActivityId ?? null}::text)
    )`;

export interface AdjustTeamHeadCountersOptions {
  readonly teamId: string;
  readonly postDelta: number;
  readonly eventDelta: number;
  readonly activityId?: string;
}

export const adjustTeamHeadCountersSql = ({
  teamId,
  postDelta,
  eventDelta,
  activityId,
}: AdjustTeamHeadCountersOptions) => {
  const postCount = Prisma.sql`GREATEST(0, "postCount" + ${postDelta}::int)`;
  const eventCount = Prisma.sql`GREATEST(0, "eventCount" + ${eventDelta}::int)`;
  const latestActivityId = Prisma.sql`GREATEST("latestActivityId", ${activityId ?? null}::text)`;

  return Prisma.sql`
  UPDATE "TeamHead"
  SET "postCount" = ${postCount},
      "eventCount" = ${eventCount},
      "latestActivityId" = ${latestActivityId},
      "updatedAt" = (now() AT TIME ZONE 'UTC')
  WHERE "id" = ${teamId}
    AND (
      "postCount" IS DISTINCT FROM ${postCount}
      OR "eventCount" IS DISTINCT FROM ${eventCount}
      OR "latestActivityId" IS DISTINCT FROM ${latestActivityId}
    )`;
};
