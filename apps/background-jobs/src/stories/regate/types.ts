import type { AgentMemoryScopeKind } from "@reintersect/database/generatedClient";
import type { StoryAudience, StoryAudienceKind, StoryGate } from "@reintersect/effect/schema";
import type { StoryReadBlock } from "@reintersect/story-doc";
import type { StoryEvidenceRef } from "#stories/jobs/types";
import type { RegateScopeSchema, RegateStorySourcesPayload } from "./contract.ts";
import { type Array, Data, type HashMap, type Option } from "effect";

export type RegateScope = typeof RegateScopeSchema.Type;

export type RegateStorySourcesInput = typeof RegateStorySourcesPayload.Type;

export interface RequestRegateOptions {
  readonly organizationId: string;
  readonly scope: RegateScope;
}

export type RegateEntity = Data.TaggedEnum<{
  Conversation: { readonly postId: string; readonly teamId: string };
  Decision: { readonly decisionId: string; readonly postId: string; readonly teamId: string };
  Call: { readonly callId: string; readonly teamId: string };
  AgentChat: { readonly agentConversationId: string };
}>;

export const RegateEntity = Data.taggedEnum<RegateEntity>();

export interface RegateSource {
  readonly id: string;
  readonly storyId: string;
  readonly organizationId: string;
  readonly sourceKey: string;
  readonly entity: RegateEntity;
  readonly held: StoryGate | null;
}

export interface NarrowedSource extends RegateSource {
  readonly gate: StoryGate;
  readonly target: StoryGate;
}

export interface RegateGroup {
  readonly sourceKey: string;
  readonly entity: RegateEntity;
  readonly gate: StoryGate;
  readonly target: StoryGate;
}

export interface RegateRefGroup {
  readonly sourceKey: string;
  readonly gate: StoryGate;
  readonly target: StoryGate;
  readonly refs: ReadonlyArray<StoryEvidenceRef>;
}

export interface SourcesOfScopeOptions {
  readonly organizationId: string;
  readonly scope: RegateScope;
}

export interface NarrowedSourcesOptions {
  readonly organizationId: string;
  readonly sources: ReadonlyArray<RegateSource>;
}

export interface HeldGateCheck {
  readonly held: StoryGate;
  readonly target: StoryGate;
}

export interface SafeGatesOptions {
  readonly organizationId: string;
  readonly checks: ReadonlyArray<HeldGateCheck>;
}

export interface CitingBlocksOptions {
  readonly organizationId: string;
  readonly groups: ReadonlyArray<RegateRefGroup>;
}

export interface CitingBlock {
  readonly storyId: string;
  readonly blockId: string;
  readonly sourceKey: string;
  readonly ref: StoryEvidenceRef;
}

export interface BlockCitation {
  readonly blockId: string;
  readonly ref: StoryEvidenceRef;
}

export interface CoveredStoriesOptions {
  readonly organizationId: string;
  readonly storyIds: ReadonlyArray<string>;
  readonly targets: ReadonlyArray<StoryGate>;
}

export interface RegateDocSource {
  readonly sourceKey: string;
  readonly gate: StoryGate;
  readonly target: StoryGate;
  readonly blockIds: Array.NonEmptyReadonlyArray<string>;
  readonly citations: ReadonlyArray<BlockCitation>;
}

export interface PurgeUnhideableOptions {
  readonly storyId: string;
  readonly writeId: string;
  readonly blockIds: ReadonlyArray<string>;
  readonly citations: ReadonlyArray<BlockCitation>;
  readonly blocks: ReadonlyArray<StoryReadBlock>;
  readonly outermost: HashMap.HashMap<string, string>;
}

export interface RegateStoryDocOptions {
  readonly organizationId: string;
  readonly storyId: string;
  readonly requestKey: string;
  readonly sources: ReadonlyArray<RegateDocSource>;
}

export type RegateWriteStep = "gate" | "outer" | "purge";

export interface RegateWriteIdOptions {
  readonly storyId: string;
  readonly requestKey: string;
  readonly step: RegateWriteStep;
  readonly gate: StoryGate;
  readonly blockIds: ReadonlyArray<string>;
}

export interface RejectedRegate {
  readonly sourceKey: string;
  readonly gate: StoryGate;
}

export type StoryDocRegate = Data.TaggedEnum<{
  Written: {
    readonly storyId: string;
    readonly gatedBlocks: number;
    readonly rejected: ReadonlyArray<RejectedRegate>;
    readonly purged: boolean;
    readonly reactionsChanged: number;
  };
  Missing: { readonly storyId: string };
  Failed: { readonly storyId: string; readonly reason: string };
}>;

export const StoryDocRegate = Data.taggedEnum<StoryDocRegate>();

export interface StoryBlockRef {
  readonly storyId: string;
  readonly blockId: string;
}

export interface DerivedBatch {
  readonly gate: StoryGate;
  readonly target: StoryGate;
  readonly refs: ReadonlyArray<StoryEvidenceRef>;
  readonly blocks: ReadonlyArray<StoryBlockRef>;
}

export interface SteersOnBlocksOptions {
  readonly organizationId: string;
  readonly blocks: ReadonlyArray<StoryBlockRef>;
}

export interface CitingSteer {
  readonly id: string;
  readonly storyId: string;
  readonly gateKey: string;
  readonly memberId: string | null;
}

export interface NarrowSteersOptions {
  readonly organizationId: string;
  readonly batch: DerivedBatch;
  readonly steers: ReadonlyArray<CitingSteer>;
}

export interface HeldNarrowingOptions {
  readonly organizationId: string;
  readonly gate: StoryGate;
  readonly target: StoryGate;
  readonly helds: ReadonlyArray<StoryGate | null>;
}

export type HeldNarrowing = "keep" | "narrow" | "inexpressible";

export interface NarrowDerivedOptions {
  readonly organizationId: string;
  readonly batch: DerivedBatch;
}

export interface DerivedPairsOptions {
  readonly organizationId: string;
  readonly pairs: string;
}

export interface DerivedRowsOptions extends DerivedPairsOptions {
  readonly storyIds: ReadonlyArray<string>;
}

export interface NarrowRevisionsOptions extends DerivedRowsOptions {
  readonly batch: DerivedBatch;
}

export interface DropBriefSentencesOptions {
  readonly organizationId: string;
  readonly batch: DerivedBatch;
  readonly storyIds: ReadonlyArray<string>;
}

export interface RetractMemoryFactsOptions {
  readonly organizationId: string;
  readonly batch: DerivedBatch;
  readonly steerIds: ReadonlyArray<string>;
  readonly citingStoryIds: ReadonlyArray<string>;
}

export interface ScopesWithinOptions {
  readonly organizationId: string;
  readonly scopes: ReadonlyArray<MemoryScopeRow>;
  readonly target: StoryGate;
}

export interface MemoryScopeRow {
  readonly scopeKind: AgentMemoryScopeKind;
  readonly teamId: string | null;
  readonly memberId: string | null;
  readonly pairMemberAId: string | null;
  readonly pairMemberBId: string | null;
}

export interface LooseMessagesOptions {
  readonly organizationId: string;
  readonly teamId: string;
}

export interface DerivedNarrowing {
  readonly whereStandsCleared: ReadonlyArray<string>;
  readonly waitingPeopleCleared: ReadonlyArray<string>;
  readonly revisionsNarrowed: number;
  readonly revisionsCleared: number;
  readonly phaseWhysCleared: number;
  readonly briefsTrimmed: number;
  readonly memoryFactsRetracted: number;
  readonly memoriesRetired: number;
  readonly steersNarrowed: number;
  readonly guidanceNarrowed: number;
  readonly guidanceRetired: number;
}

export interface GateCheckState {
  readonly after: Option.Option<string>;
  readonly pages: number;
  readonly mismatched: number;
  readonly done: boolean;
}

export interface CoverageCheckState {
  readonly after: Option.Option<string>;
  readonly pages: number;
  readonly uncovered: number;
  readonly done: boolean;
}

export interface RefGate {
  readonly gate: StoryGate;
  readonly target: StoryGate;
}

export interface CurrentRefGatesOptions {
  readonly organizationId: string;
  readonly refs: ReadonlyArray<StoryEvidenceRef>;
}

export interface ScopeStoriesOptions {
  readonly organizationId: string;
  readonly scope: RegateScope;
}

export interface StoryCoverageGapsOptions {
  readonly organizationId: string;
  readonly storyIds: ReadonlyArray<string>;
}

export interface CoverageStory {
  readonly storyId: string;
  readonly sources: Array.NonEmptyReadonlyArray<RegateDocSource>;
}

export interface StoryCoverageGaps {
  readonly stories: ReadonlyArray<CoverageStory>;
  readonly groups: ReadonlyArray<RegateRefGroup>;
  readonly cited: ReadonlyArray<CitingBlock>;
}

export interface StoryAudienceOutgrownOptions {
  readonly organizationId: string;
  readonly storyIds: ReadonlyArray<string>;
  readonly whereStandsCleared: ReadonlyArray<string>;
}

export interface StoryAudienceColumns {
  readonly audienceKind: StoryAudienceKind;
  readonly audienceTeamId: string | null;
  readonly audiencePairAId: string | null;
  readonly audiencePairBId: string | null;
  readonly audienceAgentConversationId: string | null;
  readonly audienceMemberId: string | null;
}

export type StoryAudienceVerdict = Data.TaggedEnum<{
  Move: {
    readonly storyId: string;
    readonly from: StoryAudience;
    readonly held: StoryAudienceColumns;
    readonly gate: StoryGate;
  };
  Rewrite: { readonly storyId: string; readonly whereStandsSet: boolean };
}>;

export const StoryAudienceVerdict = Data.taggedEnum<StoryAudienceVerdict>();

export interface SettleOutgrownOptions {
  readonly organizationId: string;
  readonly verdicts: ReadonlyArray<StoryAudienceVerdict>;
}

export interface OutgrownSettled {
  readonly moved: ReadonlyArray<string>;
  readonly rewritten: ReadonlyArray<string>;
}
