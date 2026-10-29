import type { StoryAudience, StoryGate } from "@reintersect/effect/schema";
import { Data, type HashMap, type HashSet, type Option } from "effect";

export type Readers = Data.TaggedEnum<{
  AllActiveMembers: Record<never, never>;
  Members: { readonly memberIds: HashSet.HashSet<string> };
}>;

export const Readers = Data.taggedEnum<Readers>();

export interface CoverageFacts {
  readonly audienceReaders: Readers;
  readonly audienceSealed: boolean;
  readonly gateReaders: Option.Option<HashSet.HashSet<string>>;
}

export type UnitGate = Option.Option<StoryGate>;

export type UnitGates = HashMap.HashMap<string, UnitGate>;

export interface GateLoadOptions {
  readonly organizationId: string;
  readonly ids: ReadonlyArray<string>;
}

export interface CircleIdsOptions {
  readonly organizationId: string;
  readonly teamIds: ReadonlyArray<string>;
}

export interface ConversationGateFacts {
  readonly teamId: string;
}

export type CallPlace = Data.TaggedEnum<{
  Circle: { readonly teamId: string };
  Pair: { readonly memberAId: string; readonly memberBId: string };
}>;

export const CallPlace = Data.taggedEnum<CallPlace>();

export interface DmWindowGateFacts {
  readonly memberAId: string;
  readonly memberBId: string;
}

export interface AgentChatShare {
  readonly teamId: string;
  readonly activeMemberCount: number;
}

export interface AgentChatGateFacts {
  readonly agentConversationId: string;
  readonly shares: ReadonlyArray<AgentChatShare>;
}

export interface CodingSessionGateFacts {
  readonly memberId: string;
}

export interface ReadersOfGatesOptions {
  readonly organizationId: string;
  readonly gates: ReadonlyArray<StoryGate>;
}

export interface ReadersOfAudienceOptions {
  readonly organizationId: string;
  readonly audience: StoryAudience;
}

export interface FilterCoveredOptions {
  readonly organizationId: string;
  readonly audience: StoryAudience;
  readonly gates: ReadonlyArray<UnitGate>;
}

export interface CircleSealedOptions {
  readonly organizationId: string;
  readonly teamId: string;
}

export interface CoversGateOptions {
  readonly organizationId: string;
  readonly audience: StoryAudience;
  readonly gate: UnitGate;
}

export interface PersonMergeGateOptions {
  readonly source: StoryAudience;
  readonly target: StoryAudience;
}

export interface MergeParty {
  readonly audience: StoryAudience;
  readonly readers: Readers;
}

export interface MergeCompatibilityOptions {
  readonly source: MergeParty;
  readonly target: MergeParty;
}

export interface LoadMergeCompatibilityOptions extends PersonMergeGateOptions {
  readonly organizationId: string;
}

export interface MergeGate {
  readonly gate: StoryGate | null;
}

export type MergeRefusal = "narrowerTarget";
