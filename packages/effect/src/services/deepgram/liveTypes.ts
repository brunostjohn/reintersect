import type { DeepgramClient } from "@deepgram/sdk";
import type { LiveTranscriptionResult } from "#services/liveTranscription/index";
import { Array, Match, Option, pipe, Schema } from "effect";

const DeepgramLiveWordSchema = Schema.Struct({
  word: Schema.String,
  punctuated_word: Schema.optional(Schema.String),
  start: Schema.Number,
  end: Schema.Number,
  confidence: Schema.Number,
});

const DeepgramLiveAlternativeSchema = Schema.Struct({
  transcript: Schema.String,
  confidence: Schema.Number,
  words: Schema.Array(DeepgramLiveWordSchema),
});

const DeepgramLiveResultsSchema = Schema.Struct({
  type: Schema.Literal("Results"),
  start: Schema.Number,
  duration: Schema.Number,
  is_final: Schema.optionalWith(Schema.Boolean, { default: () => false }),
  speech_final: Schema.optionalWith(Schema.Boolean, { default: () => false }),
  channel: Schema.Struct({ alternatives: Schema.Array(DeepgramLiveAlternativeSchema) }),
});

const DeepgramLiveUtteranceEndSchema = Schema.Struct({
  type: Schema.Literal("UtteranceEnd"),
  last_word_end: Schema.Number,
});

const DeepgramLiveSpeechStartedSchema = Schema.Struct({
  type: Schema.Literal("SpeechStarted"),
  timestamp: Schema.Number,
});

const DeepgramLiveMetadataSchema = Schema.Struct({
  type: Schema.Literal("Metadata"),
  request_id: Schema.String,
});

export const DeepgramLiveMessageSchema = Schema.Union(
  DeepgramLiveResultsSchema,
  DeepgramLiveUtteranceEndSchema,
  DeepgramLiveSpeechStartedSchema,
  DeepgramLiveMetadataSchema,
);
export type DeepgramLiveMessage = Schema.Schema.Type<typeof DeepgramLiveMessageSchema>;

type DeepgramLiveResults = Schema.Schema.Type<typeof DeepgramLiveResultsSchema>;

export type DeepgramLiveConnectArgs = Parameters<DeepgramClient["listen"]["v1"]["connect"]>[0];

export interface DeepgramLiveSocketHandlers {
  readonly onMessage: (message: unknown) => void;
  readonly onClose: (code: number) => void;
  readonly onError: (error: unknown) => void;
}

export interface DeepgramLiveSocket {
  readonly listen: (handlers: DeepgramLiveSocketHandlers) => void;
  readonly open: () => Promise<unknown>;
  readonly sendMedia: (pcm: Uint8Array) => void;
  readonly sendKeepAlive: () => void;
  readonly sendCloseStream: () => void;
  readonly close: () => void;
}

export interface DeepgramLiveSocketFactoryShape {
  readonly create: (args: DeepgramLiveConnectArgs) => Promise<DeepgramLiveSocket>;
}

const toTranscript = (message: DeepgramLiveResults): LiveTranscriptionResult => {
  const alternative = Array.head(message.channel.alternatives);

  return {
    kind: "transcript",
    startSeconds: message.start,
    endSeconds: message.start + message.duration,
    text: Option.match(alternative, { onNone: () => "", onSome: (best) => best.transcript }),
    confidence: Option.match(alternative, { onNone: () => 0, onSome: (best) => best.confidence }),
    words: pipe(
      alternative,
      Option.match({ onNone: () => [], onSome: (best) => best.words }),
      Array.map((word) => ({
        word: word.punctuated_word ?? word.word,
        startSeconds: word.start,
        endSeconds: word.end,
        confidence: word.confidence,
      })),
    ),
    final: message.is_final,
    speechFinal: message.speech_final,
  };
};

export const toLiveTranscriptionResult = Match.type<DeepgramLiveMessage>().pipe(
  Match.discriminatorsExhaustive("type")({
    Results: (message) => Option.some(toTranscript(message)),
    UtteranceEnd: (message) =>
      Option.some<LiveTranscriptionResult>({
        kind: "utteranceEnd",
        lastWordEndSeconds: message.last_word_end,
      }),
    SpeechStarted: () => Option.none<LiveTranscriptionResult>(),
    Metadata: () => Option.none<LiveTranscriptionResult>(),
  }),
);
