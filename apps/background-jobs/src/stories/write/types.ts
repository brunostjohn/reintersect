import type {
  ConversationChangeSource,
  StoryBlockOwner,
  StoryGate,
  StoryGuidanceKind,
  StoryPhase,
  StorySteerKind,
} from "@reintersect/effect/schema";
import type { StoryReadResult } from "@reintersect/story-doc";
import type { ProvenanceSource } from "@reintersect/tiptap/isomorphic";
import type { MessageRunSource, StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import type { StoryEvidenceSpeaker } from "#stories/voice/types";
import type { StoryOp, StoryOpDrop, StoryWriteProblem } from "#stories/write/contract";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { type Array, Data, type DateTime, type HashSet, type Option } from "effect";

export const STORY_EVIDENCE_KINDS = [
  "message",
  "statusChange",
  "cardLine",
  "decision",
  "callSegment",
  "dmExcerpt",
  "agentAnswer",
  "codingSession",
] as const;

export type StoryEvidenceKind = (typeof STORY_EVIDENCE_KINDS)[number];

export interface StoryEvidenceEntry {
  readonly key: string;
  readonly kind: StoryEvidenceKind;
  readonly provenance: ProvenanceSource;
  readonly gate: StoryGate | null;
  readonly at: DateTime.Utc;
  readonly authorMemberId: string | null;
  readonly authorName?: string;
  readonly sourceKey: string;
  readonly excerpt: string;
  readonly phase: StoryPhase | null;
  readonly speakers?: ReadonlyArray<StoryEvidenceSpeaker>;
  readonly run?: MessageRunSource;
}

export const STORY_BLOCK_REGIONS = ["title", "now", "history", "body", "live"] as const;

export type StoryBlockRegion = (typeof STORY_BLOCK_REGIONS)[number];

export const STORY_PARAGRAPH_KIND = "paragraph";

export const STORY_HEADING_KIND = "heading";

export const STORY_PRIVATE_SECTION_KIND = STORY_NODE.privateSection;

export const STORY_CHART_KIND = STORY_NODE.chart;

export const STORY_MESSAGE_RUN_KIND = STORY_NODE.messageRun;

export const STORY_GATED_SENTENCE_KIND = "gatedSentence";

export const STORY_ALREADY_TOLD = "already told";

export interface StoryBlockSentence {
  readonly text: string;
  readonly cites: ReadonlyArray<string>;
}

export interface StoryHistoryDated {
  readonly at: DateTime.Utc;
  readonly until: Option.Option<DateTime.Utc>;
}

export interface StoryBlockView {
  readonly blockId: string;
  readonly region: StoryBlockRegion;
  readonly gate: StoryGate | null;
  readonly owner: StoryBlockOwner;
  readonly lastHumanEditAt: Option.Option<DateTime.Utc>;
  readonly kind: string;
  readonly sentences: ReadonlyArray<StoryBlockSentence>;
  readonly dated?: StoryHistoryDated;
}

export interface StoryInlineLink {
  readonly keys: ReadonlyArray<string>;
  readonly text: string;
  readonly matchCase: boolean;
  readonly node: StoryNodeJson;
}

export type StoryPass = Data.TaggedEnum<{
  Audience: Record<never, never>;
  Gate: { readonly gate: StoryGate };
  Readers: { readonly gates: Array.NonEmptyReadonlyArray<StoryGate> };
}>;

export const StoryPass = Data.taggedEnum<StoryPass>();

export interface StoryTitleView {
  readonly emoji: string | null;
  readonly title: string;
  readonly lastHumanEditAt: Option.Option<DateTime.Utc>;
}

export interface StoryStatusView {
  readonly phase: StoryPhase;
  readonly phaseSource: ConversationChangeSource;
  readonly phaseChangedAt: DateTime.Utc;
}

export interface StoryDeletedSentence {
  readonly text: string;
  readonly at: DateTime.Utc;
}

export interface StoryPassContext {
  readonly storyId: string;
  readonly pass: StoryPass;
  readonly covered: (gate: StoryGate | null) => boolean;
  readonly evidence: ReadonlyMap<string, StoryEvidenceEntry>;
  readonly blocks: ReadonlyArray<StoryBlockView>;
  readonly title: StoryTitleView;
  readonly status: StoryStatusView;
  readonly waitingOnCandidates: ReadonlySet<string>;
  readonly sourcePhases: ReadonlyArray<StoryPhase>;
  readonly sourceTitles: ReadonlyArray<string>;
  readonly deletedSentences: ReadonlyArray<StoryDeletedSentence>;
  readonly storyStartedAt: DateTime.Utc;
  readonly storyCreatedAt: DateTime.Utc;
  readonly now: DateTime.Utc;
  readonly read: StoryReadResult;
  readonly unsettledBlockIds: ReadonlySet<string>;
  readonly inlineLinks?: ReadonlyArray<StoryInlineLink>;
}

export interface StoryOpAt {
  readonly index: number;
  readonly op: StoryOp;
}

export interface SimulatedStoryBlock extends StoryBlockView {
  readonly writtenBy: Option.Option<number>;
}

export interface StoryUpdateValidation {
  readonly ops: ReadonlyArray<StoryOp>;
  readonly problems: ReadonlyArray<StoryWriteProblem>;
  readonly drops: ReadonlyArray<StoryOpDrop>;
}

export interface StoryCoverage {
  readonly ungated: boolean;
  readonly gates: HashSet.HashSet<StoryGate>;
}

export type StoryGuidanceOrigin = Data.TaggedEnum<{
  Person: { readonly name: string; readonly at: DateTime.Utc };
  Steer: { readonly name: string; readonly kind: StorySteerKind; readonly at: DateTime.Utc };
  Distilled: { readonly at: DateTime.Utc };
}>;

export const StoryGuidanceOrigin = Data.taggedEnum<StoryGuidanceOrigin>();

export interface StoryGuidanceLine {
  readonly kind: StoryGuidanceKind;
  readonly text: string;
  readonly assertedAt: Option.Option<DateTime.Utc>;
  readonly origin: StoryGuidanceOrigin;
}

export interface StoryRecentEdit {
  readonly kind: StorySteerKind;
  readonly name: string;
  readonly blockId: Option.Option<string>;
  readonly instruction: Option.Option<string>;
  readonly before: Option.Option<string>;
  readonly after: Option.Option<string>;
  readonly at: DateTime.Utc;
}
