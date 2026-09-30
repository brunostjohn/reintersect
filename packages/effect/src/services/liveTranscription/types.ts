import type { Effect, Scope, Stream } from "effect";
import type { LiveTranscriptionError } from "./errors";

export interface LiveTranscriptionConnectOptions {
  readonly encoding: "linear16";
  readonly sampleRate: number;
  readonly channels: number;
  readonly keyterms: ReadonlyArray<string>;
}

export interface LiveTranscriptionWord {
  readonly word: string;
  readonly startSeconds: number;
  readonly endSeconds: number;
  readonly confidence: number;
}

export interface LiveTranscriptionTranscript {
  readonly kind: "transcript";
  readonly startSeconds: number;
  readonly endSeconds: number;
  readonly text: string;
  readonly confidence: number;
  readonly words: ReadonlyArray<LiveTranscriptionWord>;
  readonly final: boolean;
  readonly speechFinal: boolean;
}

export interface LiveTranscriptionUtteranceEnd {
  readonly kind: "utteranceEnd";
  readonly lastWordEndSeconds: number;
}

export type LiveTranscriptionResult = LiveTranscriptionTranscript | LiveTranscriptionUtteranceEnd;

export interface LiveTranscriptionConnection {
  readonly send: (pcm: Uint8Array) => Effect.Effect<void, LiveTranscriptionError>;
  readonly keepAlive: Effect.Effect<void, LiveTranscriptionError>;
  readonly finish: Effect.Effect<void, LiveTranscriptionError>;
  readonly results: Stream.Stream<LiveTranscriptionResult, LiveTranscriptionError>;
}

export interface LiveTranscriptionShape {
  readonly connect: (
    options: LiveTranscriptionConnectOptions,
  ) => Effect.Effect<LiveTranscriptionConnection, LiveTranscriptionError, Scope.Scope>;
}
