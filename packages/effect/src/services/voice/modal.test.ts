import type { VoiceStreamTarget } from "#services/voice/types";
import {
  HttpClient,
  HttpClientError,
  type HttpClientRequest,
  HttpClientResponse,
} from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import {
  Cause,
  ConfigProvider,
  Effect,
  Exit,
  Fiber,
  Layer,
  Option,
  Redacted,
  Stream,
  TestClock,
} from "effect";
import { SpeakerDiarizationModal, SpeakerEmbeddingLive } from "#services/voice/modal";
import {
  SpeakerDiarization,
  SpeakerEmbedding,
  type VoiceServiceError,
  VoiceStreamTransport,
} from "#services/voice/types";

const TOKEN = "voice-token";
const PROXY_KEY = "wk-voice";
const PROXY_SECRET = "ws-voice";
const EMBEDDING = Array.from({ length: 256 }, (_, index) => (index === 0 ? 1 : 0));
const ONE_SECOND_PCM = new Int16Array(16_000);

const ENABLED_VARS: ReadonlyArray<readonly [string, string]> = [
  ["VOICE_SERVICE_URL", "https://voice.modal.test/"],
  ["VOICE_SERVICE_TOKEN", TOKEN],
  ["VOICE_SERVICE_PROXY_KEY", PROXY_KEY],
  ["VOICE_SERVICE_PROXY_SECRET", PROXY_SECRET],
];

const ENABLED = ConfigProvider.fromMap(new Map(ENABLED_VARS));

const SERVICE_HEADERS = {
  authorization: "",
  proxyKey: PROXY_KEY,
  proxySecret: PROXY_SECRET,
  token: TOKEN,
};

const DISABLED = ConfigProvider.fromMap(new Map([["VOICE_IDENTITY_ENABLED", "false"]]));

const EMBED_RESULT = {
  model: "wespeaker-resnet34-lm",
  modelVersion: "wespeaker-resnet34-lm@abc1234",
  dims: 256,
  embedding: EMBEDDING,
  speechMs: 870,
};

const DIARIZE_RESULT = {
  model: "nemotron-3-diarization",
  modelVersion: "nemotron-3-diarization@def5678",
  durationMs: 12_000,
  frameMs: 80,
  segments: [
    { startMs: 0, endMs: 4000, speaker: 0 },
    { startMs: 3800, endMs: 12_000, speaker: 1 },
  ],
  speakers: [
    {
      index: 0,
      speechMs: 4000,
      cleanSpeechMs: 3800,
      embedding: EMBEDDING,
      embedder: "wespeaker-resnet34-lm@abc1234",
      clips: [{ startMs: 0, endMs: 3800 }],
    },
    {
      index: 1,
      speechMs: 8200,
      cleanSpeechMs: 2000,
      embedding: null,
      embedder: "wespeaker-resnet34-lm@abc1234",
      clips: [],
    },
  ],
};

interface SentHeaders {
  readonly authorization: string;
  readonly proxyKey: string;
  readonly proxySecret: string;
  readonly token: string;
}

interface SentRequest {
  readonly method: string;
  readonly url: string;
  readonly headers: SentHeaders;
  readonly body: HttpClientRequest.HttpClientRequest["body"];
}

type Reply = Response | "network";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const httpLayer = (sent: Array<SentRequest>, replies: ReadonlyArray<Reply>) =>
  Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request) => {
      sent.push({
        method: request.method,
        url: request.url,
        headers: {
          authorization: request.headers.authorization ?? "",
          proxyKey: request.headers["modal-key"] ?? "",
          proxySecret: request.headers["modal-secret"] ?? "",
          token: request.headers["x-voice-token"] ?? "",
        },
        body: request.body,
      });

      const reply = replies[Math.min(sent.length, replies.length) - 1] ?? "network";

      return reply === "network"
        ? Effect.fail(
            new HttpClientError.RequestError({ request, reason: "Transport", cause: "offline" }),
          )
        : Effect.succeed(HttpClientResponse.fromWeb(request, reply.clone()));
    }),
  );

const transportLayer = (opened: Array<VoiceStreamTarget>) =>
  Layer.succeed(VoiceStreamTransport, {
    open: (target) =>
      Effect.sync(() => {
        opened.push(target);

        return { send: () => Effect.void, frames: Stream.empty };
      }),
  });

const bodyBytes = (request: SentRequest | undefined) =>
  request?.body._tag === "Uint8Array" ? request.body.body : new Uint8Array();

const failureReason = (exit: Exit.Exit<unknown, VoiceServiceError>) =>
  Exit.match(exit, {
    onSuccess: () => "succeeded",
    onFailure: (cause) =>
      Option.match(Cause.failureOption(cause), {
        onNone: () => "died",
        onSome: (error) => error.reason,
      }),
  });

const withRetries = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const fiber = yield* Effect.fork(Effect.exit(effect));
    yield* TestClock.adjust("1 minute");

    return yield* Fiber.join(fiber);
  });

interface EmbedOptions {
  readonly sent: Array<SentRequest>;
  readonly replies: ReadonlyArray<Reply>;
  readonly config?: ConfigProvider.ConfigProvider;
  readonly pcm?: Int16Array;
}

const embedExit = ({ sent, replies, config = ENABLED, pcm = ONE_SECOND_PCM }: EmbedOptions) =>
  Effect.gen(function* () {
    const speakerEmbedding = yield* SpeakerEmbedding;

    return yield* withRetries(speakerEmbedding.embed(pcm));
  }).pipe(
    Effect.provide(SpeakerEmbeddingLive.pipe(Layer.provide(httpLayer(sent, replies)))),
    Effect.withConfigProvider(config),
  );

const diarizationLayer = (sent: Array<SentRequest>, replies: ReadonlyArray<Reply>) =>
  SpeakerDiarizationModal.pipe(
    Layer.provide(Layer.merge(httpLayer(sent, replies), transportLayer([]))),
  );

describe("SpeakerEmbeddingLive", () => {
  it.effect("posts 16 kHz PCM to /embed with the proxy credentials and the voice token", () =>
    Effect.gen(function* () {
      const sent: Array<SentRequest> = [];

      const result = yield* embedExit({ sent, replies: [json(EMBED_RESULT)] }).pipe(Effect.flatten);

      expect(result.embedding).toHaveLength(256);
      expect(result.modelVersion).toBe("wespeaker-resnet34-lm@abc1234");
      expect(sent).toHaveLength(1);
      expect(sent[0]).toMatchObject({
        method: "POST",
        url: "https://voice.modal.test/embed",
        headers: SERVICE_HEADERS,
        body: { _tag: "Uint8Array", contentType: "application/octet-stream" },
      });
      expect(bodyBytes(sent[0]).byteLength).toBe(32_000);
    }),
  );

  it.effect("rejects audio outside 0.5 to 30 seconds without calling the service", () =>
    Effect.gen(function* () {
      const sent: Array<SentRequest> = [];

      const exit = yield* embedExit({ sent, replies: [], pcm: new Int16Array(100) });

      expect(failureReason(exit)).toBe("BadAudio");
      expect(sent).toHaveLength(0);
    }),
  );

  it.effect("fails with Disabled and sends nothing when voice identity is off", () =>
    Effect.gen(function* () {
      const sent: Array<SentRequest> = [];

      const exit = yield* embedExit({ sent, replies: [], config: DISABLED });

      expect(failureReason(exit)).toBe("Disabled");
      expect(sent).toHaveLength(0);
    }),
  );

  it.effect.each([
    "VOICE_SERVICE_URL",
    "VOICE_SERVICE_TOKEN",
    "VOICE_SERVICE_PROXY_KEY",
    "VOICE_SERVICE_PROXY_SECRET",
  ])("runs disabled and sends nothing without %s", (missing) =>
    Effect.gen(function* () {
      const sent: Array<SentRequest> = [];

      const exit = yield* embedExit({
        sent,
        replies: [json(EMBED_RESULT)],
        config: ConfigProvider.fromMap(new Map(ENABLED_VARS.filter(([name]) => name !== missing))),
      });

      expect(failureReason(exit)).toBe("Disabled");
      expect(sent).toHaveLength(0);
    }),
  );

  it.effect.each([
    { status: 400, reason: "BadAudio" },
    { status: 401, reason: "Unauthorized" },
    { status: 403, reason: "Unauthorized" },
    { status: 413, reason: "BadAudio" },
    { status: 415, reason: "BadAudio" },
    { status: 422, reason: "BadAudio" },
    { status: 404, reason: "Internal" },
  ])("maps status $status to $reason in one attempt", ({ status, reason }) =>
    Effect.gen(function* () {
      const sent: Array<SentRequest> = [];

      const exit = yield* embedExit({ sent, replies: [json({ detail: "no" }, status)] });

      expect(failureReason(exit)).toBe(reason);
      expect(sent).toHaveLength(1);
    }),
  );

  it.effect.each([
    { status: 429, reason: "Overloaded" },
    { status: 503, reason: "Overloaded" },
    { status: 500, reason: "Unavailable" },
  ])("retries status $status as $reason, then gives up", ({ status, reason }) =>
    Effect.gen(function* () {
      const sent: Array<SentRequest> = [];

      const exit = yield* embedExit({ sent, replies: [json({ detail: "busy" }, status)] });

      expect(failureReason(exit)).toBe(reason);
      expect(sent).toHaveLength(4);
    }),
  );

  it.effect.each([
    { status: 400, reason: "BadAudio" },
    { status: 401, reason: "Unauthorized" },
    { status: 500, reason: "Internal" },
  ] as const)(
    "reads the service's own $reason error at status $status without retrying",
    ({ status, reason }) =>
      Effect.gen(function* () {
        const sent: Array<SentRequest> = [];

        const exit = yield* embedExit({
          sent,
          replies: [json({ reason, message: "from the service" }, status)],
        });

        expect(failureReason(exit)).toBe(reason);
        expect(sent).toHaveLength(1);
      }),
  );

  it.effect("recovers when an overloaded service answers on a retry", () =>
    Effect.gen(function* () {
      const sent: Array<SentRequest> = [];

      const exit = yield* embedExit({
        sent,
        replies: [json({ detail: "busy" }, 503), json(EMBED_RESULT)],
      });

      expect(failureReason(exit)).toBe("succeeded");
      expect(sent).toHaveLength(2);
    }),
  );

  it.effect("retries an unreachable service as Unavailable", () =>
    Effect.gen(function* () {
      const sent: Array<SentRequest> = [];

      const exit = yield* embedExit({ sent, replies: ["network"] });

      expect(failureReason(exit)).toBe("Unavailable");
      expect(sent).toHaveLength(4);
    }),
  );

  it.effect("fails an unreadable response as Internal without retrying", () =>
    Effect.gen(function* () {
      const sent: Array<SentRequest> = [];

      const exit = yield* embedExit({
        sent,
        replies: [json({ ...EMBED_RESULT, embedding: [1, 0] })],
      });

      expect(failureReason(exit)).toBe("Internal");
      expect(sent).toHaveLength(1);
    }),
  );
});

describe("SpeakerDiarizationModal", () => {
  it.effect("posts the audio URL to /diarize and decodes segments and speakers", () =>
    Effect.gen(function* () {
      const sent: Array<SentRequest> = [];

      const result = yield* Effect.gen(function* () {
        const diarization = yield* SpeakerDiarization;

        return yield* diarization.diarize({ audioUrl: "https://r2.test/memo.webm?signature=1" });
      }).pipe(
        Effect.provide(diarizationLayer(sent, [json(DIARIZE_RESULT)])),
        Effect.withConfigProvider(ENABLED),
      );

      expect(result.segments).toHaveLength(2);
      expect(result.speakers[1]?.embedding).toBeNull();
      expect(result.speakers[0]?.embedder).toStrictEqual({
        model: "wespeaker-resnet34-lm",
        modelVersion: "abc1234",
      });
      expect(sent[0]).toMatchObject({
        method: "POST",
        url: "https://voice.modal.test/diarize",
        headers: SERVICE_HEADERS,
        body: { _tag: "Uint8Array", contentType: "application/json" },
      });
      expect(JSON.parse(new TextDecoder().decode(bodyBytes(sent[0])))).toStrictEqual({
        audioUrl: "https://r2.test/memo.webm?signature=1",
      });
    }),
  );

  it.effect("rejects a diarization whose embedder id has no version", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.gen(function* () {
        const diarization = yield* SpeakerDiarization;

        return yield* Effect.exit(diarization.diarize({ audioUrl: "https://r2.test/memo.webm" }));
      }).pipe(
        Effect.provide(
          diarizationLayer(
            [],
            [
              json({
                ...DIARIZE_RESULT,
                speakers: [{ ...DIARIZE_RESULT.speakers[0], embedder: "wespeaker-resnet34-lm" }],
              }),
            ],
          ),
        ),
        Effect.withConfigProvider(ENABLED),
      );

      expect(failureReason(exit)).toBe("Internal");
    }),
  );

  it.effect("warms the service with a GET and swallows failures", () =>
    Effect.gen(function* () {
      const sent: Array<SentRequest> = [];

      const exit = yield* Effect.gen(function* () {
        const diarization = yield* SpeakerDiarization;

        return yield* withRetries(diarization.warm);
      }).pipe(
        Effect.provide(diarizationLayer(sent, [json({ detail: "cold" }, 500)])),
        Effect.withConfigProvider(ENABLED),
      );

      expect(Exit.isSuccess(exit)).toBe(true);
      expect(sent[0]).toMatchObject({
        method: "GET",
        url: "https://voice.modal.test/warm",
        headers: SERVICE_HEADERS,
      });
      expect(sent).toHaveLength(4);
    }),
  );

  it.scoped("opens the stream on the WebSocket URL with the service credentials", () =>
    Effect.gen(function* () {
      const opened: Array<VoiceStreamTarget> = [];

      yield* Effect.gen(function* () {
        const diarization = yield* SpeakerDiarization;

        yield* diarization.stream();
      }).pipe(
        Effect.provide(
          SpeakerDiarizationModal.pipe(
            Layer.provide(Layer.merge(httpLayer([], []), transportLayer(opened))),
          ),
        ),
        Effect.withConfigProvider(ENABLED),
      );

      expect(opened.map((target) => target.url)).toStrictEqual(["wss://voice.modal.test/stream"]);
      expect(
        opened.map(({ credentials }) => ({
          token: Redacted.value(credentials.token),
          proxyKey: Redacted.value(credentials.proxyKey),
          proxySecret: Redacted.value(credentials.proxySecret),
        })),
      ).toStrictEqual([{ token: TOKEN, proxyKey: PROXY_KEY, proxySecret: PROXY_SECRET }]);
    }),
  );

  it.scoped("turns every operation off without requests when voice identity is off", () =>
    Effect.gen(function* () {
      const sent: Array<SentRequest> = [];
      const opened: Array<VoiceStreamTarget> = [];

      const [diarizeExit, streamExit] = yield* Effect.gen(function* () {
        const diarization = yield* SpeakerDiarization;

        yield* diarization.warm;

        return yield* Effect.all([
          Effect.exit(diarization.diarize({ audioUrl: "https://r2.test/a.webm" })),
          Effect.exit(diarization.stream()),
        ]);
      }).pipe(
        Effect.provide(
          SpeakerDiarizationModal.pipe(
            Layer.provide(Layer.merge(httpLayer(sent, []), transportLayer(opened))),
          ),
        ),
        Effect.withConfigProvider(DISABLED),
      );

      expect(failureReason(diarizeExit)).toBe("Disabled");
      expect(failureReason(streamExit)).toBe("Disabled");
      expect(sent).toHaveLength(0);
      expect(opened).toHaveLength(0);
    }),
  );
});
