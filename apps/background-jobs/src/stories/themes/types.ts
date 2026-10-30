import type { StorySourceKind } from "@reintersect/database/generatedClient";
import type { StoryAudience, StoryGate } from "@reintersect/effect/schema";
import type { StoryRejectReason } from "@reintersect/story-doc";
import type { CandidateStory, CascadeUnit, WindowSignal } from "#stories/assign/types";
import { type Array, Data, type HashMap, type Option } from "effect";

export interface StoryGraphEdge {
  readonly source: string;
  readonly target: string;
  readonly weight: number;
}

export type StoryCommunity = Array.NonEmptyReadonlyArray<string>;

export interface StoryUnitMeta {
  readonly kind: StorySourceKind;
  readonly hasDecision: boolean;
  readonly replyCount: number;
  readonly assigned: boolean;
  readonly startedAt: Date;
  readonly lastActivityAt: Date;
}

export interface RoomGraph {
  readonly nodes: ReadonlyArray<string>;
  readonly edges: ReadonlyArray<StoryGraphEdge>;
}

export const STORY_EXPLICIT_LINK_KINDS = [
  "mention",
  "callTopic",
  "initiatedFrom",
  "merged",
  "overlap",
] as const;

export type StoryExplicitLinkKind = (typeof STORY_EXPLICIT_LINK_KINDS)[number];

export interface StoryUnitLink {
  readonly source: string;
  readonly target: string;
}

export interface StoryExplicitLink extends StoryUnitLink {
  readonly kind: StoryExplicitLinkKind;
}

export interface StorySimilarLink extends StoryUnitLink {
  readonly score: number;
}

export interface StoryEdgeUnit {
  readonly unitKey: string;
  readonly embedding: Option.Option<ReadonlyArray<number>>;
  readonly participantIds: ReadonlyArray<string>;
  readonly entityKeys: ReadonlyArray<string>;
  readonly resourceKeys: ReadonlyArray<string>;
  readonly startedAt: Date;
  readonly lastActivityAt: Date;
}

export interface EdgeSignals {
  readonly units: ReadonlyArray<StoryEdgeUnit>;
  readonly explicit: ReadonlyArray<StoryExplicitLink>;
  readonly similar: ReadonlyArray<StorySimilarLink>;
}

export interface StoryUnitVector {
  readonly unitKey: string;
  readonly vector: ReadonlyArray<number>;
}

export interface StoryNeighbor {
  readonly unitKey: string;
  readonly cosine: number;
}

export interface StoryCosineBaseline {
  readonly mean: number;
  readonly sd: number;
}

export interface StorySemanticBar {
  readonly knnMinCosine: number;
  readonly roomRelative: boolean;
}

export interface StoryUnitEmbeddingState {
  readonly sourceKey: string;
  readonly eligible: boolean;
  readonly needsEmbedding: boolean;
}

export const STORY_EMBEDDING_DIMENSIONS = 512;

export interface StoryUnitJudgement {
  readonly unitCount: number;
  readonly judgedAt: Date;
}

export interface DetectionUnit {
  readonly unit: CascadeUnit;
  readonly features: StoryEdgeUnit;
  readonly judgement: Option.Option<StoryUnitJudgement>;
}

export interface DetectionRoom {
  readonly roomKey: string;
  readonly gate: Option.Option<StoryGate>;
  readonly candidates: ReadonlyArray<CandidateStory>;
  readonly units: HashMap.HashMap<string, DetectionUnit>;
  readonly meta: HashMap.HashMap<string, StoryUnitMeta>;
  readonly graph: RoomGraph;
}

export interface DetectionCluster {
  readonly unitKeys: Array.NonEmptyReadonlyArray<string>;
  readonly centroid: Option.Option<ReadonlyArray<number>>;
}

export type ClusterMatch = Data.TaggedEnum<{
  Join: { readonly storyId: string; readonly score: number };
  Absorb: { readonly storyId: string; readonly score: number };
  Judge: Record<never, never>;
}>;

export const ClusterMatch = Data.taggedEnum<ClusterMatch>();

export interface MatchClusterOptions {
  readonly cluster: DetectionCluster;
  readonly stories: ReadonlyArray<CandidateStory>;
}

export interface PromotionTargetOptions {
  readonly story: CandidateStory;
  readonly workspaceStories: ReadonlyArray<CandidateStory>;
}

export interface StoryCreationCandidate {
  readonly title: string;
  readonly emoji: string | null;
  readonly confidence: number;
  readonly units: Array.NonEmptyReadonlyArray<CascadeUnit>;
}

export interface CreationFromOptions {
  readonly meta: HashMap.HashMap<string, StoryUnitMeta>;
  readonly title: string;
  readonly emoji: string | null;
  readonly confidence: number;
  readonly units: ReadonlyArray<CascadeUnit>;
}

export interface StoryProposal {
  readonly storyId: string;
  readonly creation: StoryCreationCandidate;
}

export interface ClusterOutcome {
  readonly joined: number;
  readonly absorbed: number;
  readonly oneOff: number;
  readonly smallTalk: number;
  readonly creations: ReadonlyArray<StoryCreationCandidate>;
  readonly windowSignals: ReadonlyArray<WindowSignal>;
}

export interface StoryDuplicateJoin {
  readonly storyId: string;
  readonly units: Array.NonEmptyReadonlyArray<CascadeUnit>;
  readonly score: number;
}

export interface SameRunCreations {
  readonly creations: ReadonlyArray<StoryCreationCandidate>;
  readonly joins: ReadonlyArray<StoryDuplicateJoin>;
}

export interface SameRunCheck extends SameRunCreations {
  readonly merged: number;
  readonly costUsd: Option.Option<number>;
  readonly calls: number;
}

export interface JudgedThemeBatch {
  readonly outcome: ClusterOutcome;
  readonly costUsd: Option.Option<number>;
  readonly calls: number;
}

export const STORY_DETECTION_TRIGGERS = ["nightly", "pool", "backfill", "import"] as const;

export type StoryDetectionTrigger = (typeof STORY_DETECTION_TRIGGERS)[number];

export interface RunThemeDetectionOptions {
  readonly organizationId: string;
  readonly roomKey: string;
  readonly trigger: StoryDetectionTrigger;
  readonly rejudge: ReadonlyArray<string>;
}

export interface ThemeDetectionResult {
  readonly createdStoryIds: ReadonlyArray<string>;
  readonly joined: number;
  readonly absorbed: number;
  readonly oneOff: number;
  readonly smallTalk: number;
  readonly promoted: number;
  readonly costUsd: number | null;
  readonly windowSignals: ReadonlyArray<WindowSignal>;
}

export interface PromotionStory {
  readonly storyId: string;
  readonly audience: StoryAudience;
}

export interface PromoteStoryOptions {
  readonly organizationId: string;
  readonly story: PromotionStory;
  readonly target: PromotionStory;
}

export type PromotionOutcome = Data.TaggedEnum<{
  Promoted: { readonly storyId: string; readonly sources: number; readonly steers: number };
  Rejected: { readonly reason: StoryRejectReason };
  Skipped: { readonly reason: PromotionSkipReason };
}>;

export const PromotionOutcome = Data.taggedEnum<PromotionOutcome>();

export const PROMOTION_SKIP_REASONS = [
  "notNarrower",
  "unavailable",
  "noResult",
  "alreadyMerged",
  "missing",
] as const;

export type PromotionSkipReason = (typeof PROMOTION_SKIP_REASONS)[number];
