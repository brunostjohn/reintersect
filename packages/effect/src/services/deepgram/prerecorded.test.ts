import type { DeepgramTranscribeUrlArgs } from "#services/deepgram/prerecorded";
import { DeepgramError as DeepgramSdkError, DeepgramTimeoutError } from "@deepgram/sdk";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { BatchTranscription } from "#services/batchTranscription/index";
import {
  DeepgramBatchTranscription,
  DeepgramPrerecordedClient,
  toBatchTranscriptionError,
} from "#services/deepgram/prerecorded";

const AUDIO_URL = "https://r2.test/memos/memo-1.webm?X-Amz-Signature=secret";

const RESPONSE = {
  metadata: {
    request_id: "request-1",
    sha256: "sha",
    created: "2026-10-22T10:00:00Z",
    duration: 4.25,
    channels: 1,
    models: ["model-1"],
    model_info: {},
  },
  results: {
    channels: [
      {
        alternatives: [
          {
            transcript: "Ship it Friday.",
            confidence: 0.97,
            words: [
              { word: "ship", punctuated_word: "Ship", start: 0.5, end: 0.8, confidence: 0.99 },
              { word: "it", start: 0.8, end: 1.0004, confidence: 0.98 },
              { word: "friday", punctuated_word: "Friday.", start: 1, end: 1.5 },
            ],
          },
        ],
      },
    ],
  },
};

interface TranscribeOptions {
  readonly calls: Array<DeepgramTranscribeUrlArgs>;
  readonly respond: () => Promise<unknown>;
  readonly keyterms?: ReadonlyArray<string>;
}

const transcribeWith = ({ calls, respond, keyterms = [] }: TranscribeOptions) =>
  Effect.gen(function* () {
    const batch = yield* BatchTranscription;

    return yield* batch.transcribe({ audioUrl: AUDIO_URL, keyterms });
  }).pipe(
    Effect.provide(
      DeepgramBatchTranscription.pipe(
        Layer.provide(
          Layer.succeed(DeepgramPrerecordedClient, {
            transcribeUrl: (args) => {
              calls.push(args);

              return respond();
            },
          }),
        ),
      ),
    ),
  );

describe("DeepgramBatchTranscription", () => {
  it.effect("transcribes the URL with nova-3, language detection, formatting and keyterms", () =>
    Effect.gen(function* () {
      const calls: Array<DeepgramTranscribeUrlArgs> = [];

      yield* transcribeWith({
        calls,
        respond: () => Promise.resolve(RESPONSE),
        keyterms: ["Reintersect", "Fabia"],
      });

      expect(calls).toStrictEqual([
        {
          url: AUDIO_URL,
          model: "nova-3",
          smart_format: true,
          punctuate: true,
          detect_language: true,
          keyterm: ["Reintersect", "Fabia"],
        },
      ]);
    }),
  );

  it.effect("caps keyterms at 50 and leaves them out when there are none", () =>
    Effect.gen(function* () {
      const calls: Array<DeepgramTranscribeUrlArgs> = [];
      const keyterms = Array.from({ length: 60 }, (_, index) => `term-${index}`);

      yield* transcribeWith({ calls, respond: () => Promise.resolve(RESPONSE), keyterms });
      yield* transcribeWith({ calls, respond: () => Promise.resolve(RESPONSE) });

      expect(calls[0]?.keyterm).toStrictEqual(keyterms.slice(0, 50));
      expect(calls[1]?.keyterm).toBeUndefined();
    }),
  );

  it.effect("returns punctuated words in milliseconds with the audio duration", () =>
    Effect.gen(function* () {
      const transcript = yield* transcribeWith({
        calls: [],
        respond: () => Promise.resolve(RESPONSE),
      });

      expect(transcript).toStrictEqual({
        durationMs: 4250,
        language: null,
        words: [
          { startMs: 500, endMs: 800, text: "Ship", confidence: 0.99 },
          { startMs: 800, endMs: 1000, text: "it", confidence: 0.98 },
          { startMs: 1000, endMs: 1500, text: "Friday.", confidence: null },
        ],
      });
    }),
  );

  it.effect("reports the language Deepgram detected", () =>
    Effect.gen(function* () {
      const [channel] = RESPONSE.results.channels;
      const transcript = yield* transcribeWith({
        calls: [],
        respond: () =>
          Promise.resolve({
            ...RESPONSE,
            results: { channels: [{ ...channel, detected_language: "de" }] },
          }),
      });

      expect(transcript.language).toBe("de");
    }),
  );

  it.effect("fails as InvalidResponse when Deepgram only accepts the request", () =>
    Effect.gen(function* () {
      const error = yield* transcribeWith({
        calls: [],
        respond: () => Promise.resolve({ request_id: "request-1" }),
      }).pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "BatchTranscriptionError",
        provider: "deepgram",
        reason: "InvalidResponse",
        retryable: false,
      });
    }),
  );

  it.effect("transcribes once more without keyterms when Deepgram rejects the request", () =>
    Effect.gen(function* () {
      const calls: Array<DeepgramTranscribeUrlArgs> = [];
      const transcript = yield* transcribeWith({
        calls,
        respond: () =>
          calls.length === 1
            ? Promise.reject(new DeepgramSdkError({ statusCode: 400 }))
            : Promise.resolve(RESPONSE),
        keyterms: ["Reintersect", "Fabia"],
      });

      expect(calls.map(({ keyterm }) => keyterm)).toStrictEqual([
        ["Reintersect", "Fabia"],
        undefined,
      ]);
      expect(transcript.durationMs).toBe(4250);
    }),
  );

  it.effect("sends one request and fails on a rejection when there were no keyterms", () =>
    Effect.gen(function* () {
      const calls: Array<DeepgramTranscribeUrlArgs> = [];
      const error = yield* transcribeWith({
        calls,
        respond: () => Promise.reject(new DeepgramSdkError({ statusCode: 400 })),
      }).pipe(Effect.flip);

      expect(calls).toHaveLength(1);
      expect(error).toMatchObject({ reason: "Upstream", retryable: false });
    }),
  );

  it.effect("fails with the second rejection when the request without keyterms fails too", () =>
    Effect.gen(function* () {
      const calls: Array<DeepgramTranscribeUrlArgs> = [];
      const error = yield* transcribeWith({
        calls,
        respond: () => Promise.reject(new DeepgramSdkError({ statusCode: 400 })),
        keyterms: ["Reintersect"],
      }).pipe(Effect.flip);

      expect(calls).toHaveLength(2);
      expect(error).toMatchObject({ reason: "Upstream", retryable: false });
    }),
  );

  it.effect("never drops keyterms for a failure that is not a rejected request", () =>
    Effect.gen(function* () {
      const calls: Array<DeepgramTranscribeUrlArgs> = [];

      yield* transcribeWith({
        calls,
        respond: () => Promise.reject(new DeepgramSdkError({ statusCode: 502 })),
        keyterms: ["Reintersect"],
      }).pipe(Effect.flip);

      expect(calls).toHaveLength(1);
    }),
  );

  it.effect("classifies a rejected request through the SDK error", () =>
    Effect.gen(function* () {
      const error = yield* transcribeWith({
        calls: [],
        respond: () => Promise.reject(new DeepgramSdkError({ statusCode: 429 })),
      }).pipe(Effect.flip);

      expect(error).toMatchObject({ reason: "RateLimited", retryable: true });
    }),
  );
});

describe("toBatchTranscriptionError", () => {
  it.each([
    {
      name: "401",
      error: new DeepgramSdkError({ statusCode: 401 }),
      reason: "Unauthorized",
      retryable: false,
    },
    {
      name: "403",
      error: new DeepgramSdkError({ statusCode: 403 }),
      reason: "Unauthorized",
      retryable: false,
    },
    {
      name: "400",
      error: new DeepgramSdkError({ statusCode: 400 }),
      reason: "Upstream",
      retryable: false,
    },
    {
      name: "429",
      error: new DeepgramSdkError({ statusCode: 429 }),
      reason: "RateLimited",
      retryable: true,
    },
    {
      name: "502",
      error: new DeepgramSdkError({ statusCode: 502 }),
      reason: "Upstream",
      retryable: true,
    },
    {
      name: "timeout",
      error: new DeepgramTimeoutError("timed out"),
      reason: "Network",
      retryable: true,
    },
    { name: "network", error: new TypeError("fetch failed"), reason: "Network", retryable: true },
  ])("maps $name to $reason", ({ error, reason, retryable }) => {
    expect(toBatchTranscriptionError(error)).toMatchObject({
      _tag: "BatchTranscriptionError",
      provider: "deepgram",
      reason,
      retryable,
    });
  });
});
