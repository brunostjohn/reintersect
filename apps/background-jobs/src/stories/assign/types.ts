import type { StoryAudience, StoryGate, StorySourceKind } from "@reintersect/effect/schema";
import type { Array, HashMap, HashSet, Option } from "effect";
import { Data } from "effect";

export const CASCADE_TRIGGERS = ["decision", "phase", "callSummary", "correction"] as const;

export type CascadeTrigger = (typeof CASCADE_TRIGGERS)[number];

export const STORY_STANDINGS = ["live", "dismissed", "merged", "archived"] as const;

export type StoryStanding = (typeof STORY_STANDINGS)[number];

export const CASCADE_RULES = ["explicit", "similar", "judge"] as const;

export type CascadeRule = (typeof CASCADE_RULES)[number];

export type ApplyRule = CascadeRule | "cluster" | "requested";

export type WindowUrgency = "urgent" | "normal";

export interface StandingFacts {
  readonly dismissedAt: Date | null;
  readonly mergedIntoStoryId: string | null;
  readonly archivedAt: Date | null;
}

export interface UnitMembership {
  readonly storyId: string;
  readonly standing: StoryStanding;
  readonly centroid: Option.Option<ReadonlyArray<number>>;
}

export interface CascadeUnit {
  readonly unitKey: string;
  readonly kind: StorySourceKind;
  readonly sourceId: string;
  readonly gate: Option.Option<StoryGate>;
  readonly eligible: boolean;
  readonly embedding: Option.Option<ReadonlyArray<number>>;
  readonly startedAt: Date;
  readonly lastActivityAt: Date;
  readonly memberships: ReadonlyArray<UnitMembership>;
  readonly triggers: ReadonlyArray<CascadeTrigger>;
}

export interface CandidateStory {
  readonly storyId: string;
  readonly state: StoryStanding;
  readonly audience: StoryAudience;
  readonly activeUnitKeys: HashSet.HashSet<string>;
  readonly removedUnitKeys: HashSet.HashSet<string>;
  readonly centroid: Option.Option<ReadonlyArray<number>>;
}

export const STORY_STRUCTURAL_LINK_KINDS = ["callTopic", "initiatedFrom", "merged"] as const;

export type CascadeLink = "none" | "strong" | "structural";

export interface CascadeEdge {
  readonly unitKey: string;
  readonly weight: number;
  readonly link: CascadeLink;
}

export interface UnitNeighborhood {
  readonly closest: ReadonlyArray<CascadeEdge>;
  readonly total: number;
}

export interface ScoredStory {
  readonly storyId: string;
  readonly score: number;
}

export interface VotedStory extends ScoredStory {
  readonly lift: Option.Option<number>;
  readonly crossRoom: boolean;
}

export type CascadeDecision = Data.TaggedEnum<{
  Assign: { readonly storyId: string; readonly rule: CascadeRule; readonly score: number };
  Absorb: { readonly storyId: string; readonly score: number };
  Keep: { readonly storyIds: ReadonlyArray<string>; readonly rejudge: boolean };
  Pool: Record<never, never>;
  Judge: { readonly candidates: Array.NonEmptyReadonlyArray<ScoredStory> };
  Gone: { readonly storyIds: ReadonlyArray<string> };
  Skip: Record<never, never>;
}>;

export const CascadeDecision = Data.taggedEnum<CascadeDecision>();

export interface RoomUnitVector {
  readonly unitKey: string;
  readonly vector: ReadonlyArray<number>;
}

export interface RoomCosineBaseline {
  readonly mean: number;
  readonly sd: number;
}

export interface RoomVectors {
  readonly units: ReadonlyArray<RoomUnitVector>;
  readonly baseline: Option.Option<RoomCosineBaseline>;
}

export interface DecideUnitOptions {
  readonly unit: CascadeUnit;
  readonly edges: ReadonlyArray<CascadeEdge>;
  readonly crossRooms: HashMap.HashMap<string, RoomVectors>;
  readonly candidates: ReadonlyArray<CandidateStory>;
  readonly centroidMedians: HashMap.HashMap<string, number>;
}

export interface VoteRoom {
  readonly edgesByUnit: Record<string, ReadonlyArray<CascadeEdge>>;
  readonly vectors: ReadonlyArray<ReadonlyArray<number>>;
  readonly crossRooms: HashMap.HashMap<string, RoomVectors>;
}

export interface WindowSignal {
  readonly storyId: string;
  readonly urgency: WindowUrgency;
}

export interface CascadeAssignment {
  readonly unitKey: string;
  readonly storyId: string;
  readonly rule: CascadeRule;
  readonly score: number;
  readonly sink: boolean;
}

export interface CascadeOutcome {
  readonly assignments: ReadonlyArray<CascadeAssignment>;
  readonly windowSignals: ReadonlyArray<WindowSignal>;
  readonly rejudge: ReadonlyArray<string>;
  readonly poolGrowth: HashMap.HashMap<string, number>;
}

export interface HeldSourceRow {
  readonly sourceKey: string;
  readonly gateKey: string;
}

export interface HeldUnitGate {
  readonly gateKey: string;
  readonly unit: CascadeUnit;
}

export interface RegatesOfOptions {
  readonly organizationId: string;
  readonly held: ReadonlyArray<HeldUnitGate>;
}

export interface RoomUnitsOptions {
  readonly organizationId: string;
  readonly roomKey: string;
  readonly unitKeys: ReadonlyArray<string>;
}

export interface AssignCascadeOptions extends RoomUnitsOptions {
  readonly onlyStoryIds?: ReadonlyArray<string>;
  readonly voteRoom?: VoteRoom;
}

export interface SourceRef {
  readonly sourceKey: string;
  readonly kind: StorySourceKind;
  readonly id: string;
}

export interface SourceLabel {
  readonly title: string;
  readonly line: Option.Option<string>;
  readonly place: Option.Option<string>;
}

export interface AssignJudgeUnit {
  readonly kind: StorySourceKind;
  readonly title: string;
  readonly line: Option.Option<string>;
  readonly startedAt: Date;
  readonly lastActivityAt: Date;
  readonly place: Option.Option<string>;
}

export interface AssignJudgeStory {
  readonly id: string;
  readonly title: string;
  readonly emoji: Option.Option<string>;
  readonly now: Option.Option<string>;
  readonly recentSourceTitles: ReadonlyArray<string>;
}

export interface AssignJudgeInput {
  readonly unit: AssignJudgeUnit;
  readonly stories: Array.NonEmptyReadonlyArray<AssignJudgeStory>;
}

export interface ApplyAssignment {
  readonly unit: CascadeUnit;
  readonly storyId: string;
  readonly rule: ApplyRule;
  readonly score: number;
}

export interface ProfileAddition {
  readonly storyId: string;
  readonly vector: ReadonlyArray<number>;
  readonly weight: number;
}

export interface ApplyCascadeOptions {
  readonly organizationId: string;
  readonly assignments: ReadonlyArray<ApplyAssignment>;
  readonly refreshed: ReadonlyArray<CascadeUnit>;
  readonly gone: ReadonlyArray<string>;
}
