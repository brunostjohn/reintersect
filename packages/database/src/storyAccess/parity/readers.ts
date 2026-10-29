import type { ActivitySession } from "#accessPolicies";
import type { StoryReaderFacts } from "#storyAccess/types";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_RE_MEMBER_ID,
  BRUNO_RE_USER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database/seedIds";
import { HashSet } from "effect";
import { circleAgentReader } from "#circleAgent";
import {
  STORY_PARITY_CHAT_ID,
  STORY_PARITY_CIRCLE_CHAT_ID,
  STORY_PARITY_ELSEWHERE_MEMBER_ID,
  STORY_PARITY_ELSEWHERE_USER_ID,
  STORY_PARITY_NAMELESS_MEMBER_ID,
  STORY_PARITY_NAMELESS_USER_ID,
  STORY_PARITY_PRIVATE_CIRCLE_ID,
  STORY_PARITY_PUBLIC_CHAT_ID,
  STORY_PARITY_PUBLIC_CIRCLE_ID,
} from "#storyAccess/parity/ids";

export const STORY_PARITY_PEOPLE = [
  "bruno",
  "fabia",
  "austin",
  "inactive",
  "elsewhere",
  "namelessReaderZeroRefuses",
] as const;

export const STORY_PARITY_CIRCLE_AGENT_READERS = ["personless", "personlessGranted"] as const;

export type StoryParityPerson = (typeof STORY_PARITY_PEOPLE)[number];

export type StoryParityCircleAgentReader = (typeof STORY_PARITY_CIRCLE_AGENT_READERS)[number];

export type StoryParityReader = StoryParityPerson | StoryParityCircleAgentReader;

export const STORY_PARITY_READERS: ReadonlyArray<StoryParityReader> = [
  ...STORY_PARITY_PEOPLE,
  ...STORY_PARITY_CIRCLE_AGENT_READERS,
];

export const STORY_PARITY_ZERO_REFUSED_READERS: ReadonlyArray<StoryParityReader> = [
  "namelessReaderZeroRefuses",
];

export const STORY_PARITY_SESSIONS: Readonly<Record<StoryParityReader, ActivitySession>> = {
  bruno: { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID },
  fabia: { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID },
  austin: { memberId: AUSTIN_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: AUSTIN_USER_ID },
  inactive: { memberId: BRUNO_RE_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_RE_USER_ID },
  elsewhere: {
    memberId: STORY_PARITY_ELSEWHERE_MEMBER_ID,
    orgId: SANDBOX_ORG_ID,
    userId: STORY_PARITY_ELSEWHERE_USER_ID,
  },
  namelessReaderZeroRefuses: {
    memberId: STORY_PARITY_NAMELESS_MEMBER_ID,
    orgId: REINTERSECT_ORG_ID,
    userId: STORY_PARITY_NAMELESS_USER_ID,
  },
  personless: circleAgentReader({ orgId: REINTERSECT_ORG_ID }),
  personlessGranted: circleAgentReader({
    orgId: REINTERSECT_ORG_ID,
    grantCircleId: STORY_PARITY_PRIVATE_CIRCLE_ID,
  }),
};

interface ReaderGrants {
  readonly active: boolean;
  readonly teamIds: ReadonlyArray<string>;
  readonly agentChatIds: ReadonlyArray<string>;
}

const factsOf = (reader: StoryParityReader, grants: ReaderGrants): StoryReaderFacts => ({
  memberId: STORY_PARITY_SESSIONS[reader].memberId,
  organizationId: STORY_PARITY_SESSIONS[reader].orgId,
  active: grants.active,
  readableTeamIds: HashSet.fromIterable(grants.teamIds),
  readableAgentChatIds: HashSet.fromIterable(grants.agentChatIds),
});

export const STORY_PARITY_FACTS: Readonly<Record<StoryParityReader, StoryReaderFacts>> = {
  bruno: factsOf("bruno", {
    active: true,
    teamIds: [STORY_PARITY_PRIVATE_CIRCLE_ID, STORY_PARITY_PUBLIC_CIRCLE_ID],
    agentChatIds: [STORY_PARITY_CHAT_ID, STORY_PARITY_CIRCLE_CHAT_ID, STORY_PARITY_PUBLIC_CHAT_ID],
  }),
  fabia: factsOf("fabia", {
    active: true,
    teamIds: [STORY_PARITY_PRIVATE_CIRCLE_ID],
    agentChatIds: [STORY_PARITY_CHAT_ID, STORY_PARITY_CIRCLE_CHAT_ID, STORY_PARITY_PUBLIC_CHAT_ID],
  }),
  austin: factsOf("austin", {
    active: true,
    teamIds: [],
    agentChatIds: [STORY_PARITY_CIRCLE_CHAT_ID],
  }),
  inactive: factsOf("inactive", {
    active: false,
    teamIds: [],
    agentChatIds: [STORY_PARITY_CHAT_ID],
  }),
  elsewhere: factsOf("elsewhere", { active: true, teamIds: [], agentChatIds: [] }),
  namelessReaderZeroRefuses: factsOf("namelessReaderZeroRefuses", {
    active: true,
    teamIds: [],
    agentChatIds: [],
  }),
  personless: factsOf("personless", {
    active: false,
    teamIds: [STORY_PARITY_PUBLIC_CIRCLE_ID],
    agentChatIds: [STORY_PARITY_PUBLIC_CHAT_ID],
  }),
  personlessGranted: factsOf("personlessGranted", {
    active: false,
    teamIds: [STORY_PARITY_PRIVATE_CIRCLE_ID, STORY_PARITY_PUBLIC_CIRCLE_ID],
    agentChatIds: [STORY_PARITY_CIRCLE_CHAT_ID, STORY_PARITY_PUBLIC_CHAT_ID],
  }),
};
