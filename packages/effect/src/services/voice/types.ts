import type { VoiceModelVersion } from "#services/voiceprints/types";
import {
  Context,
  type Effect,
  Option,
  ParseResult,
  type Redacted,
  Schema,
  type Scope,
  type Stream,
} from "effect";

export const VOICE_EMBEDDING_DIMS = 256;

export const VOICE_SPEAKER_CHANNELS = 8;

const MODEL_ID_PARTS = /^([^@]+)@(.+)$/u;

const ModelIdSchema = Schema.NonEmptyString;

export const modelKey = ({ model, modelVersion }: VoiceModelVersion) => `${model}@${modelVersion}`;

const EmbedderSchema = Schema.transformOrFail(
  ModelIdSchema,
  Schema.Struct({ model: Schema.NonEmptyString, modelVersion: Schema.NonEmptyString }),
  {
    strict: true,
    decode: (id, _, ast) =>
      Option.match(Option.fromNullable(MODEL_ID_PARTS.exec(id)), {
        onNone: () =>
          ParseResult.fail(new ParseResult.Type(ast, id, "An embedder id is <name>@<version>")),
        onSome: ([, model, modelVersion]) => ParseResult.succeed({ model, modelVersion }),
      }),
    encode: (version) => ParseResult.succeed(modelKey(version)),
  },
);

const MillisecondsSchema = Schema.NonNegative;

const SpeakerChannelSchema = Schema.Int.pipe(Schema.between(0, VOICE_SPEAKER_CHANNELS - 1));

const SpeakerMaskSchema = Schema.Int.pipe(Schema.between(0, 2 ** VOICE_SPEAKER_CHANNELS - 1));

const EmbeddingSchema = Schema.Array(Schema.Number).pipe(Schema.itemsCount(VOICE_EMBEDDING_DIMS));

export const VoiceWarmResponseSchema = Schema.Struct({
  ok: Schema.Literal(true),
  diarizer: ModelIdSchema,
  embedder: EmbedderSchema,
});

export const EmbeddingResultSchema = Schema.Struct({
  model: ModelIdSchema,
  modelVersion: ModelIdSchema,
  dims: Schema.Literal(VOICE_EMBEDDING_DIMS),
  embedding: EmbeddingSchema,
  speechMs: MillisecondsSchema,
});
export type EmbeddingResult = typeof EmbeddingResultSchema.Type;

const DiarizationSegmentSchema = Schema.Struct({
  startMs: MillisecondsSchema,
  endMs: MillisecondsSchema,
  speaker: SpeakerChannelSchema,
});

const DiarizationClipSchema = Schema.Struct({
  startMs: MillisecondsSchema,
  endMs: MillisecondsSchema,
});

const DiarizationSpeakerSchema = Schema.Struct({
  index: SpeakerChannelSchema,
  speechMs: MillisecondsSchema,
  cleanSpeechMs: MillisecondsSchema,
  embedding: Schema.NullOr(EmbeddingSchema),
  embedder: EmbedderSchema,
  clips: Schema.Array(DiarizationClipSchema),
});

export const DiarizationResultSchema = Schema.Struct({
  model: ModelIdSchema,
  modelVersion: ModelIdSchema,
  durationMs: MillisecondsSchema,
  frameMs: Schema.Positive,
  segments: Schema.Array(DiarizationSegmentSchema),
  speakers: Schema.Array(DiarizationSpeakerSchema),
});
export type DiarizationResult = typeof DiarizationResultSchema.Type;
export type DiarizationSegment = typeof DiarizationSegmentSchema.Type;
export type DiarizationSpeaker = typeof DiarizationSpeakerSchema.Type;

const DiarizationReadyEventSchema = Schema.Struct({
  type: Schema.Literal("ready"),
  diarizer: ModelIdSchema,
  embedder: EmbedderSchema,
  latencyMs: MillisecondsSchema,
});

const DiarizationActivityEventSchema = Schema.Struct({
  type: Schema.Literal("activity"),
  startMs: MillisecondsSchema,
  frameMs: Schema.Positive,
  masks: Schema.Array(SpeakerMaskSchema),
});

const DiarizationEmbeddingEventSchema = Schema.Struct({
  type: Schema.Literal("embedding"),
  speaker: SpeakerChannelSchema,
  embedding: EmbeddingSchema,
  cleanSpeechMs: MillisecondsSchema,
  atMs: MillisecondsSchema,
});

export const DiarizationEventSchema = Schema.Union(
  DiarizationReadyEventSchema,
  DiarizationActivityEventSchema,
  DiarizationEmbeddingEventSchema,
);
export type DiarizationEvent = typeof DiarizationEventSchema.Type;

const StreamDoneMessageSchema = Schema.Struct({ type: Schema.Literal("done") });

const StreamErrorMessageSchema = Schema.Struct({
  type: Schema.Literal("error"),
  reason: Schema.Literal("Unauthorized", "BadAudio", "Overloaded", "Internal", "Idle"),
  message: Schema.String,
});

export const VoiceStreamMessageSchema = Schema.Union(
  DiarizationReadyEventSchema,
  DiarizationActivityEventSchema,
  DiarizationEmbeddingEventSchema,
  StreamDoneMessageSchema,
  StreamErrorMessageSchema,
);
export type VoiceStreamMessage = typeof VoiceStreamMessageSchema.Type;

export const VoiceServiceErrorReason = Schema.Literal(
  "Unauthorized",
  "Unavailable",
  "BadAudio",
  "Overloaded",
  "Internal",
  "Disabled",
  "Idle",
);
export type VoiceServiceErrorReason = typeof VoiceServiceErrorReason.Type;

export class VoiceServiceError extends Schema.TaggedError<VoiceServiceError>()(
  "VoiceServiceError",
  { reason: VoiceServiceErrorReason, message: Schema.String },
) {}

export interface VoiceServiceCredentials {
  readonly token: Redacted.Redacted<string>;
  readonly proxyKey: Redacted.Redacted<string>;
  readonly proxySecret: Redacted.Redacted<string>;
}

export interface VoiceServiceEndpoint {
  readonly httpUrl: string;
  readonly streamUrl: string;
  readonly credentials: VoiceServiceCredentials;
}

export interface DiarizeInput {
  readonly audioUrl: string;
}

export interface DiarizationStream {
  readonly send: (pcm: Uint8Array) => Effect.Effect<void, VoiceServiceError>;
  readonly finish: Effect.Effect<void, VoiceServiceError>;
  readonly events: Stream.Stream<DiarizationEvent, VoiceServiceError>;
}

export interface SpeakerEmbeddingShape {
  readonly embed: (pcm: Int16Array) => Effect.Effect<EmbeddingResult, VoiceServiceError>;
}

export interface SpeakerDiarizationShape {
  readonly warm: Effect.Effect<void>;
  readonly diarize: (input: DiarizeInput) => Effect.Effect<DiarizationResult, VoiceServiceError>;
  readonly stream: () => Effect.Effect<DiarizationStream, VoiceServiceError, Scope.Scope>;
}

export interface VoiceStreamTarget {
  readonly url: string;
  readonly credentials: VoiceServiceCredentials;
}

export interface VoiceStreamConnection {
  readonly send: (frame: Uint8Array | string) => Effect.Effect<void, VoiceServiceError>;
  readonly frames: Stream.Stream<Uint8Array | string, VoiceServiceError>;
}

export interface VoiceStreamTransportShape {
  readonly open: (
    target: VoiceStreamTarget,
  ) => Effect.Effect<VoiceStreamConnection, VoiceServiceError, Scope.Scope>;
}

export class SpeakerEmbedding extends Context.Tag("@reintersect/effect/services/SpeakerEmbedding")<
  SpeakerEmbedding,
  SpeakerEmbeddingShape
>() {}

export class SpeakerDiarization extends Context.Tag(
  "@reintersect/effect/services/SpeakerDiarization",
)<SpeakerDiarization, SpeakerDiarizationShape>() {}

export class VoiceStreamTransport extends Context.Tag(
  "@reintersect/effect/services/VoiceStreamTransport",
)<VoiceStreamTransport, VoiceStreamTransportShape>() {}
