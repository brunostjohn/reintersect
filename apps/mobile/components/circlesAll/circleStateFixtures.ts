import type { TeamHeadSource, TeamMemberReadStateSource } from "@reintersect/zero/helpers";

export interface TeamHeadFixture {
  readonly id?: string;
  readonly latestStreamEntryId?: string | null;
  readonly latestActivityId?: string | null;
  readonly postCount?: number;
}

export const teamHeadOf = ({
  id = "team",
  latestStreamEntryId = null,
  latestActivityId = null,
  postCount = 0,
}: TeamHeadFixture = {}): TeamHeadSource => ({
  legacyLatestStreamEntryId: null,
  legacyLatestActivityId: null,
  legacyPostCount: 0,
  legacyEventCount: 0,
  head: {
    id,
    latestStreamEntryId,
    latestActivityId,
    postCount,
    eventCount: postCount,
    createdAt: 0,
    updatedAt: 0,
  },
});

export interface ReadStateFixture {
  readonly id?: string;
  readonly chatReadEntryId?: string | null;
  readonly lastSeenActivityId?: string | null;
}

export const readStateOf = ({
  id = "membership",
  chatReadEntryId = null,
  lastSeenActivityId = null,
}: ReadStateFixture = {}): TeamMemberReadStateSource => ({
  legacyChatReadEntryId: null,
  legacyLastSeenActivityId: null,
  readState: { id, chatReadEntryId, lastSeenActivityId, updatedAt: 0 },
});
