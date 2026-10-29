import type {
  StoryAudience,
  StoryBriefSentence,
  StoryBriefSourceKind,
  StoryCitationRef,
  StoryGate,
  StoryPhase,
} from "@reintersect/effect/schema";
import type { STORY_BRIEF_TRIGGERS, WriteStoryBriefPayload } from "./contract.ts";
import { type Array, Data, type HashMap, type HashSet, type Option } from "effect";

export type StoryBriefPayload = typeof WriteStoryBriefPayload.Type;

export type StoryBriefTrigger = (typeof STORY_BRIEF_TRIGGERS)[number];

export interface RequestStoryBriefOptions {
  readonly organizationId: string;
}

export interface RequestCreatedBriefOptions {
  readonly organizationId: string;
  readonly createdStoryIds: ReadonlyArray<string>;
}

export type StoryBriefScope = Data.TaggedEnum<{
  Everyone: Record<never, never>;
  Missing: Record<never, never>;
  Viewer: { readonly memberId: string };
}>;

export const StoryBriefScope = Data.taggedEnum<StoryBriefScope>();

export type StoryBriefEvidenceKind = Exclude<StoryBriefSourceKind, "story">;

export interface StoryBriefSourceRef {
  readonly kind: StoryBriefSourceKind;
  readonly id: string;
}

export interface StoryBriefEvidenceRef extends StoryBriefSourceRef {
  readonly kind: StoryBriefEvidenceKind;
}

export interface StoryBriefSource {
  readonly ref: StoryBriefEvidenceRef;
  readonly gate: Option.Option<StoryGate>;
  readonly at: Date;
  readonly moment: Option.Option<string>;
}

export interface StoryBriefLine {
  readonly text: string;
  readonly refs: ReadonlyArray<StoryCitationRef>;
}

export interface StoryBriefNowLine extends StoryBriefLine {
  readonly gates: ReadonlyArray<StoryGate>;
}

export interface StoryBriefPhaseChange {
  readonly from: Option.Option<StoryPhase>;
  readonly to: StoryPhase;
  readonly at: Date;
  readonly why: Option.Option<string>;
  readonly refs: ReadonlyArray<StoryCitationRef>;
}

export interface StoryBriefReadable {
  readonly id: string;
  readonly audience: StoryAudience;
  readonly docGates: ReadonlyArray<StoryGate>;
  readonly sources: ReadonlyArray<StoryBriefSource>;
}

export interface StoryBriefStory extends StoryBriefReadable {
  readonly title: string;
  readonly phase: StoryPhase;
  readonly phaseChangedAt: Date;
  readonly waitingOn: ReadonlyArray<string>;
  readonly whereStands: Option.Option<StoryBriefLine>;
  readonly lastActivityAt: Date;
  readonly phaseChanges: ReadonlyArray<StoryBriefPhaseChange>;
}

export interface StoryBriefAccess {
  readonly memberIds: ReadonlyArray<string>;
  readonly readers: HashMap.HashMap<StoryGate, HashSet.HashSet<string>>;
}

export interface StoryBriefViewer {
  readonly memberId: string;
  readonly key: string;
  readonly stories: ReadonlyArray<StoryBriefStory>;
  readonly gates: ReadonlyArray<StoryGate>;
}

export interface StoryBriefRead {
  readonly storyId: string;
  readonly gates: ReadonlyArray<StoryGate>;
}

export interface StoryBriefStoryHandle {
  readonly id: string;
  readonly title: string;
  readonly gates: ReadonlyArray<StoryGate>;
  readonly shownGates: ReadonlyArray<StoryGate>;
}

export interface StoryBriefCitable {
  readonly storyIds: HashSet.HashSet<string>;
  readonly gates: ReadonlyArray<StoryGate>;
}

export interface StoryBriefEvidenceHandle extends StoryBriefCitable {
  readonly ref: StoryBriefEvidenceRef;
}

export interface StoryBriefWording {
  readonly handle: string;
  readonly gates: ReadonlyArray<StoryGate>;
  readonly grams: HashSet.HashSet<string>;
  readonly words: HashSet.HashSet<string>;
  readonly details: HashSet.HashSet<string>;
}

export interface StoryBriefHandles {
  readonly stories: HashMap.HashMap<string, StoryBriefStoryHandle>;
  readonly evidence: HashMap.HashMap<string, StoryBriefEvidenceHandle>;
  readonly lines: HashMap.HashMap<string, StoryBriefCitable>;
  readonly wording: ReadonlyArray<StoryBriefWording>;
}

export interface StoryBriefHandledLine {
  readonly line: StoryBriefNowLine;
  readonly id: Option.Option<string>;
}

export interface StoryBriefStoryMaterial {
  readonly story: StoryBriefStory;
  readonly handle: string;
  readonly gates: ReadonlyArray<StoryGate>;
  readonly sources: ReadonlyArray<StoryBriefSource>;
  readonly now: ReadonlyArray<StoryBriefHandledLine>;
}

export interface StoryBriefMaterial {
  readonly handles: StoryBriefHandles;
  readonly user: string;
}

export interface StoryBriefDraft {
  readonly sentences: ReadonlyArray<StoryBriefSentence>;
  readonly model: string | null;
  readonly promptVersion: string | null;
  readonly costUsd: number | null;
  readonly latencyMs: number | null;
  readonly copiedFromBriefId: Option.Option<string>;
}

export interface StoryBriefKeyGroup {
  readonly key: string;
  readonly viewers: Array.NonEmptyReadonlyArray<StoryBriefViewer>;
  readonly fresh: Option.Option<StoryBriefDraft>;
}

export interface StoryBriefReading {
  readonly stories: ReadonlyArray<StoryBriefStory>;
  readonly access: StoryBriefAccess;
  readonly nowLines: HashMap.HashMap<string, ReadonlyArray<StoryBriefNowLine>>;
  readonly messagePosts: HashMap.HashMap<string, string>;
  readonly briefed: HashSet.HashSet<string>;
}

export interface StoryBriefKeyOutcome {
  readonly key: string;
  readonly members: number;
  readonly sentences: number;
  readonly costUsd: number;
  readonly unavailable: boolean;
}

export interface BriefDiscordContentOptions {
  readonly organizationId: string;
  readonly viewer: StoryBriefViewer;
  readonly nowLines: HashMap.HashMap<string, ReadonlyArray<StoryBriefNowLine>>;
}

export interface SentencesVisibleOptions {
  readonly sentences: ReadonlyArray<StoryBriefSentence>;
  readonly readable: HashSet.HashSet<string>;
  readonly passes: (gate: StoryGate) => boolean;
}

export interface StoryBriefTally {
  readonly members: number;
  readonly keys: ReadonlyArray<string>;
  readonly sentences: number;
  readonly costUsd: number;
}
