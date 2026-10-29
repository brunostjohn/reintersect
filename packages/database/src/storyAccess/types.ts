import type { StoryAudienceKind, StoryComposeState } from "@reintersect/database/generatedClient";
import type { ActivitySession } from "#accessPolicies";
import { Data, type HashSet } from "effect";

export type StoryReaderGate = Data.TaggedEnum<{
  Circle: { readonly teamId: string };
  Pair: { readonly memberAId: string; readonly memberBId: string };
  AgentChat: { readonly agentConversationId: string };
  Member: { readonly memberId: string };
}>;

export const StoryReaderGate = Data.taggedEnum<StoryReaderGate>();

export interface StoryReaderFacts {
  readonly memberId: string;
  readonly organizationId: string;
  readonly active: boolean;
  readonly readableTeamIds: HashSet.HashSet<string>;
  readonly readableAgentChatIds: HashSet.HashSet<string>;
}

export interface StoryAudienceRow {
  readonly id: string;
  readonly organizationId: string;
  readonly audienceKind: StoryAudienceKind;
  readonly audienceTeamId: string | null;
  readonly audiencePairAId: string | null;
  readonly audiencePairBId: string | null;
  readonly audienceAgentConversationId: string | null;
  readonly audienceMemberId: string | null;
}

export interface StoryComposeRow {
  readonly composeState: StoryComposeState | null;
  readonly composeRequestedByMemberId: string | null;
}

export interface LoadStoryReaderFactsOptions {
  readonly session: ActivitySession;
  readonly gates: ReadonlyArray<StoryReaderGate>;
}
