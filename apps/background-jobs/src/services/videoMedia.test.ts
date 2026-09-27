import { HttpClient, type HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { MuxTest, MuxTestLayer } from "@reintersect/effect/test";
import { Cause, Effect, Exit, Fiber, Layer, Option, TestClock, Tracer } from "effect";
import { MAX_FRAME_BYTES, VideoMedia, type VideoMediaError } from "#services/videoMedia";

const PLAYBACK_ID = "playback-1";

type Reply = (request: HttpClientRequest.HttpClientRequest) => Effect.Effect<Response>;

const testLayer = (reply: Reply) => {
  const http = Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request) =>
      reply(request).pipe(Effect.map((response) => HttpClientResponse.fromWeb(request, response))),
    ),
  );

  return Layer.mergeAll(
    MuxTestLayer,
    VideoMedia.DefaultWithoutDependencies.pipe(Layer.provide(Layer.merge(http, MuxTestLayer))),
  );
};

const bytesOf = (text: string) => new TextEncoder().encode(text);

const streamOf = (chunkBytes: number, chunkCount: number) =>
  new Blob(Array.from({ length: chunkCount }, () => new Uint8Array(chunkBytes))).stream();

const withRecordedSpans = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const native = yield* Effect.tracer;

    const spans: Array<Tracer.Span> = [];
    const recording = Tracer.make({
      span: (...args) => {
        const span = native.span(...args);
        spans.push(span);
        return span;
      },
      context: (f, fiber) => native.context(f, fiber),
    });
    const result = yield* Effect.withTracer(effect, recording);

    return { result, spans };
  });

const failedReason = (exit: Exit.Exit<Uint8Array, VideoMediaError>) =>
  Exit.match(exit, {
    onFailure: (cause) => Cause.failureOption(cause).pipe(Option.map((error) => error.reason)),
    onSuccess: () => Option.none(),
  });

describe("VideoMedia.fetchFrame", () => {
  it.effect("fetches a signed jpg frame at the whole second", () =>
    Effect.gen(function* () {
      const bytes = yield* VideoMedia.fetchFrame({
        playbackId: PLAYBACK_ID,
        timeMs: 12_750,
        width: 1920,
      });
      const calls = yield* MuxTest.pipe(Effect.flatMap((mux) => mux.calls));

      expect(new TextDecoder().decode(bytes)).toBe("frame");
      expect(calls).toEqual([
        {
          operation: "signedThumbnailUrl",
          args: { playbackId: PLAYBACK_ID, timeSeconds: 12, width: 1920 },
        },
      ]);
    }).pipe(
      Effect.provide(
        testLayer((request) =>
          Effect.succeed(
            new Response(
              request.url.startsWith(`https://image.mux.com/${PLAYBACK_ID}/thumbnail.jpg`)
                ? bytesOf("frame")
                : null,
            ),
          ),
        ),
      ),
    ),
  );

  it.effect("reports a missing frame as NotFound", () =>
    Effect.gen(function* () {
      const exit = yield* VideoMedia.fetchFrame({
        playbackId: PLAYBACK_ID,
        timeMs: 0,
        width: 640,
      }).pipe(Effect.exit);

      expect(failedReason(exit)).toEqual(Option.some("NotFound"));
    }).pipe(Effect.provide(testLayer(() => Effect.succeed(new Response(null, { status: 404 }))))),
  );

  it.effect("rejects a frame whose declared length exceeds the cap", () =>
    Effect.gen(function* () {
      const exit = yield* VideoMedia.fetchFrame({
        playbackId: PLAYBACK_ID,
        timeMs: 0,
        width: 640,
      }).pipe(Effect.exit);

      expect(failedReason(exit)).toEqual(Option.some("TooLarge"));
    }).pipe(
      Effect.provide(
        testLayer(() =>
          Effect.succeed(
            new Response(bytesOf("tiny"), {
              headers: { "content-length": String(MAX_FRAME_BYTES + 1) },
            }),
          ),
        ),
      ),
    ),
  );

  it.effect("rejects a frame whose streamed body exceeds the cap", () =>
    Effect.gen(function* () {
      const exit = yield* VideoMedia.fetchFrame({
        playbackId: PLAYBACK_ID,
        timeMs: 0,
        width: 640,
      }).pipe(Effect.exit);

      expect(failedReason(exit)).toEqual(Option.some("TooLarge"));
    }).pipe(
      Effect.provide(
        testLayer(() => Effect.succeed(new Response(streamOf(MAX_FRAME_BYTES / 4, 5)))),
      ),
    ),
  );

  it.effect("times out after four seconds", () =>
    Effect.gen(function* () {
      const fiber = yield* VideoMedia.fetchFrame({
        playbackId: PLAYBACK_ID,
        timeMs: 0,
        width: 640,
      }).pipe(Effect.exit, Effect.fork);

      yield* TestClock.adjust("4 seconds");

      const exit = yield* Fiber.join(fiber);

      expect(failedReason(exit)).toEqual(Option.some("Timeout"));
    }).pipe(Effect.provide(testLayer(() => Effect.never))),
  );
});

describe("VideoMedia.fetchRendition", () => {
  it.effect("downloads the signed static rendition under the byte cap", () =>
    Effect.gen(function* () {
      const bytes = yield* VideoMedia.fetchRendition({ playbackId: PLAYBACK_ID, maxBytes: 64 });

      expect(new TextDecoder().decode(bytes)).toBe("mp4 bytes");
    }).pipe(
      Effect.provide(
        testLayer((request) =>
          Effect.succeed(
            new Response(
              request.url.startsWith(`https://stream.mux.com/${PLAYBACK_ID}/highest.mp4`)
                ? bytesOf("mp4 bytes")
                : null,
            ),
          ),
        ),
      ),
    ),
  );
});

describe("VideoMedia span attributes", () => {
  it.effect("never export the signed frame or rendition URL", () =>
    Effect.gen(function* () {
      const { spans } = yield* withRecordedSpans(
        Effect.all([
          VideoMedia.fetchFrame({ playbackId: PLAYBACK_ID, timeMs: 1000, width: 640 }),
          VideoMedia.fetchRendition({ playbackId: PLAYBACK_ID, maxBytes: 64 }),
        ]),
      );
      const names = spans.map((span) => span.name);
      const attributes = spans.flatMap((span) => [...span.attributes.values()]);

      expect(names).toEqual(
        expect.arrayContaining(["videoMedia.fetchFrame", "videoMedia.fetchRendition"]),
      );
      expect(attributes).toContain(PLAYBACK_ID);
      expect(JSON.stringify(attributes)).not.toContain("token=");
    }).pipe(Effect.provide(testLayer(() => Effect.succeed(new Response(bytesOf("media")))))),
  );
});
