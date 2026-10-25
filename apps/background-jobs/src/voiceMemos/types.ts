import type { Embedding, VoiceTranscriptLine } from "@reintersect/voice";
import type { Option } from "effect";

export type MemoSpeakerResolution = "pending" | "auto" | "confirmed" | "unknown";

export interface MemoClip {
  readonly startMs: number;
  readonly endMs: number;
}

export interface MemoVoice {
  readonly diarizerIndex: number;
  readonly speechMs: number;
  readonly cleanSpeechMs: number;
  readonly embedding: Embedding | null;
  readonly clips: ReadonlyArray<MemoClip>;
}

export interface PlannedSpeaker {
  readonly index: number;
  readonly speechMs: number;
  readonly voice: Option.Option<MemoVoice>;
}

export interface PlannedSegment {
  readonly seq: number;
  readonly speakerIndex: number;
  readonly startMs: number;
  readonly endMs: number;
  readonly text: string;
  readonly confidence: number | null;
  readonly wordCount: number;
}

export interface TranscriptPlan {
  readonly speakers: ReadonlyArray<PlannedSpeaker>;
  readonly segments: ReadonlyArray<PlannedSegment>;
}

export interface ResolvedSpeaker {
  readonly index: number;
  readonly personId: string | null;
  readonly resolution: MemoSpeakerResolution;
  readonly confidence: number | null;
}

export interface MemoAudience {
  readonly senderPersonId: string;
  readonly keyterms: ReadonlyArray<string>;
  readonly listeners: ReadonlyArray<string>;
  readonly candidatePersonIds: ReadonlyArray<string>;
}

export interface MemoTranscriptLine extends VoiceTranscriptLine {
  readonly seq: number;
  readonly endMs: number;
  readonly speakerIndex: number;
}

export interface MemoSpeakerName {
  readonly index: number;
  readonly personId: string | null;
  readonly name: string;
  readonly external: boolean;
  readonly named: boolean;
}

export type MemoSummaryCredits = Readonly<Record<string, string | null>>;
