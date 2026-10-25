import type { VoiceResolution } from "@reintersect/database/generatedClient";
import type { DiarizationSpeaker } from "@reintersect/effect/services";
import type { Array } from "effect";

export interface BufferChunk {
  readonly chunk: number;
  readonly startMs: number;
  readonly endMs: number;
  readonly objectKey: string;
}

export interface BufferedTrack {
  readonly trackSid: string;
  readonly deviceParticipantId: string;
  readonly chunks: Array.NonEmptyReadonlyArray<BufferChunk>;
}

export interface AudioSpan {
  readonly wavStartMs: number;
  readonly callStartMs: number;
  readonly durationMs: number;
}

export interface TrackAudio {
  readonly pcm: Int16Array;
  readonly spans: ReadonlyArray<AudioSpan>;
  readonly durationMs: number;
}

export interface TimedSpan {
  readonly startMs: number;
  readonly endMs: number;
}

export interface RoomSegment extends TimedSpan {
  readonly id: string;
  readonly participantId: string;
}

export interface LiveVoice {
  readonly participantId: string;
  readonly voiceIndex: number;
  readonly resolution: VoiceResolution | null;
  readonly personId: string | null;
}

export interface VoiceMerge {
  readonly from: string;
  readonly into: string;
}

export interface SegmentMove {
  readonly segmentId: string;
  readonly participantId: string;
}

export interface VoicePlan {
  readonly voices: ReadonlyMap<number, string>;
  readonly created: ReadonlyArray<number>;
  readonly merges: ReadonlyArray<VoiceMerge>;
  readonly moves: ReadonlyArray<SegmentMove>;
}

export interface RefinedVoice {
  readonly participantId: string;
  readonly held: boolean;
  readonly speaker: DiarizationSpeaker;
}

export type RefineOutcome = "pending" | "auto" | "confirmed" | "unknown";

export interface RefineResolution {
  readonly resolution: RefineOutcome;
  readonly personId: string | null;
  readonly confidence: number | null;
}
