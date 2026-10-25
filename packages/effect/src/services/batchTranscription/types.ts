import type { Effect } from "effect";
import type { BatchTranscriptionError } from "./errors";

export interface TranscriptWord {
  readonly startMs: number;
  readonly endMs: number;
  readonly text: string;
  readonly confidence: number | null;
}

export interface BatchTranscript {
  readonly durationMs: number;
  readonly language: string | null;
  readonly words: ReadonlyArray<TranscriptWord>;
}

export interface BatchTranscriptionInput {
  readonly audioUrl: string;
  readonly keyterms: ReadonlyArray<string>;
}

export interface BatchTranscriptionShape {
  readonly transcribe: (
    input: BatchTranscriptionInput,
  ) => Effect.Effect<BatchTranscript, BatchTranscriptionError>;
}
