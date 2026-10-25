export type VoiceChannel = "memo" | "personal" | "room";

export type VoiceprintSourceKind = "memo" | "meeting" | "label" | "auto";

export type VoiceResolution = "pending" | "auto" | "confirmed" | "labeled" | "unknown";

export type Embedding = ReadonlyArray<number>;

export interface VoiceSample {
  readonly id: string;
  readonly embedding: Embedding;
  readonly channel: VoiceChannel;
  readonly source: VoiceprintSourceKind;
  readonly createdAtMs: number;
  readonly speechMs: number;
}

export interface VoiceCandidate {
  readonly personId: string;
  readonly samples: ReadonlyArray<VoiceSample>;
}

export interface MatchThresholds {
  readonly accept: number;
  readonly suggest: number;
  readonly margin: number;
}

export interface VoiceThresholds {
  readonly memo: MatchThresholds;
  readonly live: MatchThresholds;
  readonly refine: MatchThresholds;
  readonly mergeSuggest: MatchThresholds;
}

export type MatchDecision =
  | {
      readonly kind: "accept";
      readonly personId: string;
      readonly score: number;
      readonly runnerUp: number;
    }
  | {
      readonly kind: "suggest";
      readonly personId: string;
      readonly score: number;
      readonly runnerUp: number;
    }
  | { readonly kind: "unknown"; readonly bestScore: number };

export interface DecideOptions {
  readonly embedding: Embedding;
  readonly candidates: ReadonlyArray<VoiceCandidate>;
  readonly thresholds: MatchThresholds;
  readonly excludedPersonIds: ReadonlySet<string>;
}

export interface SpeakerLock {
  readonly personId: string | null;
  readonly locked: boolean;
  readonly streakPersonId: string | null;
  readonly streak: number;
}

export interface SessionAssignmentInput {
  readonly speakerKey: string;
  readonly decision: MatchDecision;
}

export interface TranscriptWord {
  readonly startMs: number;
  readonly endMs: number;
  readonly text: string;
  readonly confidence: number | null;
}

export interface ActivityTimeline {
  readonly startMs: number;
  readonly frameMs: number;
  readonly masks: ReadonlyArray<number>;
}

export interface DominantSpeakerOptions {
  readonly timeline: ActivityTimeline;
  readonly startMs: number;
  readonly endMs: number;
}

export interface SpeakerRun {
  readonly speaker: number | null;
  readonly startMs: number;
  readonly endMs: number;
  readonly words: ReadonlyArray<TranscriptWord>;
  readonly text: string;
}

export interface SplitBySpeakerOptions {
  readonly words: ReadonlyArray<TranscriptWord>;
  readonly timeline: ActivityTimeline;
}

export interface TimedSpeakerSpan {
  readonly startMs: number;
  readonly endMs: number;
  readonly speaker: number;
}

export interface MajoritySpeakerOptions {
  readonly startMs: number;
  readonly endMs: number;
  readonly spans: ReadonlyArray<TimedSpeakerSpan>;
}

export interface EchoOptions {
  readonly startMs: number;
  readonly endMs: number;
  readonly text: string;
  readonly personalWords: ReadonlyArray<TranscriptWord>;
  readonly toleranceMs?: number;
}

export interface VoiceCaps {
  readonly total: number;
  readonly perChannel: number;
}

export interface SpeechPurityInput {
  readonly speechMs: number;
  readonly cleanSpeechMs: number;
}

export interface AddsDiversityOptions {
  readonly sample: Embedding;
  readonly existing: ReadonlyArray<VoiceSample>;
}

export interface SamplesToEvictOptions {
  readonly samples: ReadonlyArray<VoiceSample>;
  readonly caps: VoiceCaps;
}

export interface QuotableSegment {
  readonly seq: number;
  readonly startMs: number;
  readonly endMs: number;
  readonly text: string;
}

export interface PickQuotesOptions {
  readonly segments: ReadonlyArray<QuotableSegment>;
  readonly count?: number;
  readonly minGapMs?: number;
}

export type VoiceMemoRenderStatus = "pending" | "transcribing" | "ready" | "failed";

export interface VoiceTranscriptLine {
  readonly startMs: number;
  readonly speakerName: string;
  readonly external: boolean;
  readonly text: string;
}

export interface RenderVoiceMemoTextOptions {
  readonly assetId: string;
  readonly durationMs: number;
  readonly headline: string | null;
  readonly gist: string | null;
  readonly status: VoiceMemoRenderStatus;
  readonly lines: ReadonlyArray<VoiceTranscriptLine>;
}

export interface StructuringTextOptions {
  readonly headline: string | null;
  readonly gist: string | null;
  readonly lines: ReadonlyArray<VoiceTranscriptLine>;
}
