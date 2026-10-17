import type { LiveSchema, Query, Row } from "@reintersect/database/zero";

type TeamRow = Row<LiveSchema["tables"]["team"]>;

type TeamMemberRow = Row<LiveSchema["tables"]["teamMember"]>;

type MemberRow = Row<LiveSchema["tables"]["member"]>;

export type TeamHeadRow = Row<LiveSchema["tables"]["teamHead"]>;

export type TeamMemberReadStateRow = Row<LiveSchema["tables"]["teamMemberReadState"]>;

export type MemberPresenceRow = Row<LiveSchema["tables"]["memberPresence"]>;

export type TeamHead = Omit<TeamHeadRow, "id" | "createdAt" | "updatedAt">;

export type TeamMemberReadState = Omit<TeamMemberReadStateRow, "id" | "updatedAt">;

export type MemberPresence = Omit<MemberPresenceRow, "id" | "updatedAt">;

export interface TeamHeadSource
  extends Pick<
    TeamRow,
    "legacyLatestStreamEntryId" | "legacyLatestActivityId" | "legacyPostCount" | "legacyEventCount"
  > {
  readonly head: TeamHeadRow | null | undefined;
}

export interface TeamMemberReadStateSource
  extends Pick<TeamMemberRow, "legacyChatReadEntryId" | "legacyLastSeenActivityId"> {
  readonly readState: TeamMemberReadStateRow | null | undefined;
}

export interface MemberPresenceSource
  extends Pick<
    MemberRow,
    | "legacyPresenceOverride"
    | "legacyPresenceOverrideUntil"
    | "legacyCustomStatusEmoji"
    | "legacyCustomStatusText"
    | "legacyCustomStatusUntil"
    | "legacyInCallSince"
  > {
  readonly presence: MemberPresenceRow | null | undefined;
}

export const LEGACY_TEAM_INSERT_DEFAULTS = {
  legacyPostCount: 0,
  legacyEventCount: 0,
} satisfies Partial<TeamRow>;

export const withTeamHead = <TReturn, TPinned extends string = never>(
  q: Query<"team", LiveSchema, TReturn, TPinned>,
) => q.related("head");

export const withReadState = <TReturn, TPinned extends string = never>(
  q: Query<"teamMember", LiveSchema, TReturn, TPinned>,
) => q.related("readState");

export const withMemberPresence = <TReturn, TPinned extends string = never>(
  q: Query<"member", LiveSchema, TReturn, TPinned>,
) => q.related("presence");

export const teamHead = ({ head, ...legacy }: TeamHeadSource): TeamHead =>
  head ?? {
    latestStreamEntryId: legacy.legacyLatestStreamEntryId,
    latestActivityId: legacy.legacyLatestActivityId,
    postCount: legacy.legacyPostCount,
    eventCount: legacy.legacyEventCount,
  };

export const teamMemberReadState = ({
  readState,
  legacyChatReadEntryId,
  legacyLastSeenActivityId,
}: TeamMemberReadStateSource): TeamMemberReadState =>
  readState ?? {
    chatReadEntryId: legacyChatReadEntryId,
    lastSeenActivityId: legacyLastSeenActivityId,
  };

export const memberPresence = ({ presence, ...legacy }: MemberPresenceSource): MemberPresence =>
  presence ?? {
    presenceOverride: legacy.legacyPresenceOverride,
    presenceOverrideUntil: legacy.legacyPresenceOverrideUntil,
    customStatusEmoji: legacy.legacyCustomStatusEmoji,
    customStatusText: legacy.legacyCustomStatusText,
    customStatusUntil: legacy.legacyCustomStatusUntil,
    inCallSince: legacy.legacyInCallSince,
  };
