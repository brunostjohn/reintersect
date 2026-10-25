import type { BatchTranscriptionInput } from "#services/batchTranscription/index";
import { DeepgramClient, DeepgramError as DeepgramSdkError } from "@deepgram/sdk";
import { Array, Config, Context, Effect, Layer, Option, pipe, Redacted, Schema } from "effect";
import { BatchTranscription, BatchTranscriptionError } from "#services/batchTranscription/index";
import { toDeepgramError } from "./errors";

const BATCH_MODEL = "nova-3";
const MAX_KEYTERMS = 50;
const TRANSCRIBE_TIMEOUT_SECONDS = 300;
const MILLISECONDS_PER_SECOND = 1000;
const UNAUTHORIZED_STATUSES: ReadonlyArray<number> = [401, 403];
const BAD_REQUEST_STATUS = 400;

export type DeepgramTranscribeUrlArgs = Parameters<
  DeepgramClient["listen"]["v1"]["media"]["transcribeUrl"]
>[0];

export interface DeepgramPrerecordedClientShape {
  readonly transcribeUrl: (
    args: DeepgramTranscribeUrlArgs,
    signal: AbortSignal,
  ) => Promise<unknown>;
}

export class DeepgramPrerecordedClient extends Context.Tag(
  "@reintersect/effect/services/DeepgramPrerecordedClient",
)<DeepgramPrerecordedClient, DeepgramPrerecordedClientShape>() {}

export const DeepgramPrerecordedClientLive = Layer.effect(
  DeepgramPrerecordedClient,
  Effect.gen(function* () {
    const apiKey = yield* Config.redacted("DEEPGRAM_API_KEY");
    const client = new DeepgramClient({ apiKey: Redacted.value(apiKey) });

    return {
      transcribeUrl: (args, signal) =>
        client.listen.v1.media.transcribeUrl(args, {
          abortSignal: signal,
          maxRetries: 0,
          timeoutInSeconds: TRANSCRIBE_TIMEOUT_SECONDS,
        }),
    } satisfies DeepgramPrerecordedClientShape;
  }),
);

const DeepgramBatchWordSchema = Schema.Struct({
  word: Schema.String,
  punctuated_word: Schema.optional(Schema.String),
  start: Schema.Number,
  end: Schema.Number,
  confidence: Schema.optional(Schema.Number),
});

const DeepgramBatchResponseSchema = Schema.Struct({
  metadata: Schema.Struct({ duration: Schema.Number }),
  results: Schema.Struct({
    channels: Schema.Array(
      Schema.Struct({
        detected_language: Schema.optional(Schema.String),
        alternatives: Schema.Array(Schema.Struct({ words: Schema.Array(DeepgramBatchWordSchema) })),
      }),
    ),
  }),
});

type DeepgramBatchResponse = Schema.Schema.Type<typeof DeepgramBatchResponseSchema>;

type BatchErrorFields = Pick<BatchTranscriptionError, "reason" | "retryable" | "message">;

const batchError = (fields: BatchErrorFields) =>
  new BatchTranscriptionError({ provider: "deepgram", ...fields });

export const toBatchTranscriptionError = (error: unknown) => {
  if (
    error instanceof DeepgramSdkError &&
    error.statusCode !== undefined &&
    UNAUTHORIZED_STATUSES.includes(error.statusCode)
  )
    return batchError({
      reason: "Unauthorized",
      retryable: false,
      message: "Deepgram rejected the transcription credentials",
    });

  const { reason, retryable, message } = toDeepgramError(error);

  return batchError({ reason, retryable, message });
};

const isBadRequest = (error: unknown) =>
  error instanceof DeepgramSdkError && error.statusCode === BAD_REQUEST_STATUS;

const toMilliseconds = (seconds: number) => Math.round(seconds * MILLISECONDS_PER_SECOND);

const transcribeArgs = ({ audioUrl, keyterms }: BatchTranscriptionInput) =>
  ({
    url: audioUrl,
    model: BATCH_MODEL,
    smart_format: true,
    punctuate: true,
    detect_language: true,
    keyterm: Array.isNonEmptyReadonlyArray(keyterms)
      ? Array.take(keyterms, MAX_KEYTERMS)
      : undefined,
  }) satisfies DeepgramTranscribeUrlArgs;

const toBatchTranscript = (response: DeepgramBatchResponse) => {
  const channel = Array.head(response.results.channels);

  return {
    durationMs: toMilliseconds(response.metadata.duration),
    language: pipe(
      channel,
      Option.flatMap((first) => Option.fromNullable(first.detected_language)),
      Option.getOrNull,
    ),
    words: pipe(
      channel,
      Option.flatMap((first) => Array.head(first.alternatives)),
      Option.match({ onNone: () => [], onSome: (best) => best.words }),
      Array.map((word) => ({
        startMs: toMilliseconds(word.start),
        endMs: toMilliseconds(word.end),
        text: word.punctuated_word ?? word.word,
        confidence: word.confidence ?? null,
      })),
    ),
  };
};

export const DeepgramBatchTranscription = Layer.effect(
  BatchTranscription,
  Effect.gen(function* () {
    const client = yield* DeepgramPrerecordedClient;

    const transcribe = Effect.fn("deepgram.prerecorded.transcribe")(function* (
      input: BatchTranscriptionInput,
    ) {
      yield* Effect.annotateCurrentSpan("deepgram.keyterm_count", input.keyterms.length);

      const send = (keyterms: ReadonlyArray<string>) =>
        Effect.tryPromise({
          try: (signal) => client.transcribeUrl(transcribeArgs({ ...input, keyterms }), signal),
          catch: (error) => error,
        });

      const response = yield* send(input.keyterms).pipe(
        Effect.catchIf(
          (error) => isBadRequest(error) && Array.isNonEmptyReadonlyArray(input.keyterms),
          () =>
            Effect.logWarning("Deepgram rejected the keyterms, transcribing without them", {
              keytermCount: input.keyterms.length,
            }).pipe(
              Effect.zipRight(Effect.annotateCurrentSpan("deepgram.keyterms_dropped", true)),
              Effect.zipRight(send([])),
            ),
        ),
        Effect.mapError(toBatchTranscriptionError),
      );
      const transcript = yield* Schema.decodeUnknown(DeepgramBatchResponseSchema)(response).pipe(
        Effect.mapError(() =>
          batchError({
            reason: "InvalidResponse",
            retryable: false,
            message: "Deepgram returned a transcript that did not match the expected shape",
          }),
        ),
        Effect.map(toBatchTranscript),
      );

      yield* Effect.annotateCurrentSpan({
        "deepgram.duration_ms": transcript.durationMs,
        "deepgram.word_count": transcript.words.length,
      });

      return transcript;
    });

    return { transcribe };
  }),
);

export const DeepgramBatchTranscriptionLive = DeepgramBatchTranscription.pipe(
  Layer.provide(DeepgramPrerecordedClientLive),
);
