import type { Prisma } from "@reintersect/database/generatedClient";
import type { StoryAudienceRow, StoryComposeRow, StoryReaderFacts } from "#storyAccess/types";
import { HashSet, Match, Option } from "effect";
import {
  type ActivitySession,
  activeSessionMemberWhere,
  agentConversationAccessibleBy,
  teamAccessibleBy,
} from "#accessPolicies";
import { StoryReaderGate } from "#storyAccess/types";

export const readerPassesStoryGate = (gate: StoryReaderGate, facts: StoryReaderFacts) =>
  facts.active &&
  StoryReaderGate.$match(gate, {
    Circle: ({ teamId }) => HashSet.has(facts.readableTeamIds, teamId),
    Pair: ({ memberAId, memberBId }) =>
      facts.memberId === memberAId || facts.memberId === memberBId,
    AgentChat: ({ agentConversationId }) =>
      HashSet.has(facts.readableAgentChatIds, agentConversationId),
    Member: ({ memberId }) => facts.memberId === memberId,
  });

export const storyAudienceGate = (story: StoryAudienceRow) =>
  Match.value(story.audienceKind).pipe(
    Match.when("workspace", () => Option.none<StoryReaderGate>()),
    Match.when("circle", () =>
      Option.map(Option.fromNullable(story.audienceTeamId), (teamId) =>
        StoryReaderGate.Circle({ teamId }),
      ),
    ),
    Match.when("pair", () =>
      Option.zipWith(
        Option.fromNullable(story.audiencePairAId),
        Option.fromNullable(story.audiencePairBId),
        (memberAId, memberBId) => StoryReaderGate.Pair({ memberAId, memberBId }),
      ),
    ),
    Match.when("agentChat", () =>
      Option.map(Option.fromNullable(story.audienceAgentConversationId), (agentConversationId) =>
        StoryReaderGate.AgentChat({ agentConversationId }),
      ),
    ),
    Match.when("member", () =>
      Option.map(Option.fromNullable(story.audienceMemberId), (memberId) =>
        StoryReaderGate.Member({ memberId }),
      ),
    ),
    Match.exhaustive,
  );

export const storyAudienceAllows = (story: StoryAudienceRow, facts: StoryReaderFacts) =>
  facts.active &&
  story.organizationId === facts.organizationId &&
  (story.audienceKind === "workspace" ||
    Option.exists(storyAudienceGate(story), (gate) => readerPassesStoryGate(gate, facts)));

export const storyComposeAllows = (story: StoryComposeRow, memberId: string) =>
  story.composeState === null || story.composeRequestedByMemberId === memberId;

export const storyComposeVisibleWhere = (memberId: string) =>
  ({
    OR: [{ composeState: null }, { composeRequestedByMemberId: memberId }],
  }) satisfies Prisma.StoryWhereInput;

export const storyAccessibleWhere = (session: ActivitySession) =>
  ({
    organizationId: session.orgId,
    organization: { members: { some: activeSessionMemberWhere(session) } },
    AND: [storyComposeVisibleWhere(session.memberId)],
    OR: [
      { audienceKind: "workspace" },
      { audienceKind: "circle", audienceTeam: teamAccessibleBy(session) },
      {
        audienceKind: "pair",
        OR: [
          { audiencePairAId: session.memberId, audiencePairBId: { not: null } },
          { audiencePairAId: { not: null }, audiencePairBId: session.memberId },
        ],
      },
      {
        audienceKind: "agentChat",
        audienceAgentConversation: {
          organizationId: session.orgId,
          AND: [agentConversationAccessibleBy(session)],
        },
      },
      { audienceKind: "member", audienceMemberId: session.memberId },
    ],
  }) satisfies Prisma.StoryWhereInput;
