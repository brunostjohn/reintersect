import { createHmac, generateKeyPairSync, verify } from "node:crypto";
import { HttpServerRequest } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect, Exit, Tracer } from "effect";
import { afterEach, vi } from "vitest";
import { MuxTest, MuxTestLayer } from "#testFixtures/mux";
import { MuxConfigurationError, MuxError } from "./errors";
import { Mux } from "./service";

const { privateKey, publicKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  publicKeyEncoding: { type: "spki", format: "pem" },
  privateKeyEncoding: { type: "pkcs1", format: "pem" },
});

const WEBHOOK_SECRET = "test-webhook-secret";
const PLAYBACK_ID = "playback-abc";

const MUX_CONFIG = new Map([
  ["MUX_TOKEN_ID", "test-token-id"],
  ["MUX_TOKEN_SECRET", "test-token-secret"],
  ["MUX_SIGNING_KEY_ID", "test-signing-key"],
  ["MUX_SIGNING_PRIVATE_KEY", Buffer.from(privateKey).toString("base64")],
  ["MUX_WEBHOOK_SECRET", WEBHOOK_SECRET],
]);

const withMux = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(
    Effect.provide(Mux.Default),
    Effect.withConfigProvider(ConfigProvider.fromMap(MUX_CONFIG)),
  );

const jsonResponse = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

const decodeClaims = (token: string) => {
  const [, payload = ""] = token.split(".");

  return JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Record<string, unknown>;
};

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

const tokenFromUrl = (url: string) => new URL(url).searchParams.get("token") ?? "";

const WIRE_ASSET = {
  id: "asset-1",
  status: "ready",
  passthrough: "file-upload-1",
  upload_id: "upload-1",
  playback_ids: [
    { id: "public-id", policy: "public" },
    { id: PLAYBACK_ID, policy: "signed" },
  ],
  duration: 12.345,
  aspect_ratio: "16:9",
  resolution_tier: "1080p",
  tracks: [{ id: "track-1", type: "text", text_source: "generated_vod", status: "ready" }],
  static_renditions: { files: [{ resolution: "highest", status: "ready" }] },
};

const webhookRequest = (body: string, signature: string) =>
  HttpServerRequest.fromWeb(
    new Request("https://api.reintersect.test/integrations/mux/webhook", {
      method: "POST",
      headers: { "content-type": "application/json", "mux-signature": signature },
      body,
    }),
  );

const signWebhook = (body: string) => {
  const timestamp = Math.floor(Date.now() / 1000);
  const digest = createHmac("sha256", WEBHOOK_SECRET).update(`${timestamp}.${body}`).digest("hex");

  return `t=${timestamp},v1=${digest}`;
};

describe("Mux", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.effect("fails construction with MuxConfigurationError when config is missing", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(
        Mux.retrieveAsset("asset-1").pipe(
          Effect.provide(Mux.Default),
          Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
        ),
      );

      expect(exit).toStrictEqual(
        Exit.fail(new MuxConfigurationError({ message: "The Mux configuration is unavailable" })),
      );
    }),
  );

  it.effect("decodes a retrieved asset into the domain shape", () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse(200, { data: WIRE_ASSET }));

    return Effect.gen(function* () {
      const asset = yield* Mux.retrieveAsset("asset-1");

      expect(asset).toEqual({
        id: "asset-1",
        status: "ready",
        passthrough: "file-upload-1",
        uploadId: "upload-1",
        signedPlaybackId: PLAYBACK_ID,
        durationMs: 12_345,
        aspectRatio: "16:9",
        resolutionTier: "1080p",
        errorType: null,
        tracks: [
          {
            id: "track-1",
            type: "text",
            textSource: "generated_vod",
            status: "ready",
            languageCode: null,
          },
        ],
        staticRenditionStatus: "ready",
      });
    }).pipe(withMux);
  });

  it.effect("maps a 429 to a retryable RateLimited error", () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      jsonResponse(429, { error: { messages: ["slow down"] } }),
    );

    return Effect.gen(function* () {
      const error = yield* Effect.flip(Mux.retrieveAsset("asset-1"));

      expect(error).toBeInstanceOf(MuxError);
      expect(error).toMatchObject({
        operation: "retrieveAsset",
        reason: "RateLimited",
        retryable: true,
      });
    }).pipe(withMux);
  });

  it.effect("signs video, thumbnail and storyboard tokens for the playback id", () =>
    Effect.gen(function* () {
      const tokens = yield* Mux.signPlayback({ playbackId: PLAYBACK_ID });

      const claims = [tokens.playback, tokens.thumbnail, tokens.storyboard].map(decodeClaims);

      expect(claims.map((claim) => claim.aud)).toEqual(["v", "t", "s"]);
      expect(claims.every((claim) => claim.sub === PLAYBACK_ID)).toBe(true);
      expect(claims.every((claim) => claim.kid === "test-signing-key")).toBe(true);
      expect(tokens.expiresAtMs).toBe(12 * 60 * 60 * 1000);

      const [header = "", payload = "", signature = ""] = tokens.playback.split(".");
      expect(
        verify(
          "RSA-SHA256",
          Buffer.from(`${header}.${payload}`),
          publicKey,
          Buffer.from(signature, "base64url"),
        ),
      ).toBe(true);
    }).pipe(withMux),
  );

  it.effect("puts thumbnail params inside the JWT, not the query string", () =>
    Effect.gen(function* () {
      const url = new URL(
        yield* Mux.signedThumbnailUrl({
          playbackId: PLAYBACK_ID,
          timeSeconds: 7,
          width: 320,
          format: "webp",
        }),
      );

      expect(`${url.origin}${url.pathname}`).toBe(
        `https://image.mux.com/${PLAYBACK_ID}/thumbnail.webp`,
      );
      expect([...url.searchParams.keys()]).toEqual(["token"]);
      expect(decodeClaims(tokenFromUrl(url.href))).toMatchObject({
        aud: "t",
        sub: PLAYBACK_ID,
        time: "7",
        width: "320",
      });
    }).pipe(withMux),
  );

  it.effect("signs the highest static rendition with a video token", () =>
    Effect.gen(function* () {
      const url = yield* Mux.signedStaticRenditionUrl({ playbackId: PLAYBACK_ID });

      expect(url.startsWith(`https://stream.mux.com/${PLAYBACK_ID}/highest.mp4?token=`)).toBe(true);
      expect(decodeClaims(tokenFromUrl(url))).toMatchObject({ aud: "v", sub: PLAYBACK_ID });
    }).pipe(withMux),
  );

  it.effect("fetches a text track body with a video token", () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response("WEBVTT\n\n00:00.000 --> 00:01.000\nHi", { status: 200 }));

    return Effect.gen(function* () {
      const body = yield* Mux.fetchTextTrackVtt({ playbackId: PLAYBACK_ID, trackId: "track-1" });

      expect(body).toBe("WEBVTT\n\n00:00.000 --> 00:01.000\nHi");
      const requested = new URL(String(fetchSpy.mock.calls[0]?.[0]));
      expect(requested.pathname).toBe(`/${PLAYBACK_ID}/text/track-1.vtt`);
      expect(decodeClaims(requested.searchParams.get("token") ?? "")).toMatchObject({ aud: "v" });
    }).pipe(withMux);
  });

  it.effect("never exports the signed text track URL on a span", () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("WEBVTT", { status: 200 }));

    return Effect.gen(function* () {
      const { spans } = yield* withRecordedSpans(
        Mux.fetchTextTrackVtt({ playbackId: PLAYBACK_ID, trackId: "track-1" }),
      );
      const attributes = spans.flatMap((span) => [...span.attributes.values()]);

      expect(spans.map((span) => span.name)).toContain("mux.fetchTextTrackVtt");
      expect(attributes).toContain(PLAYBACK_ID);
      expect(JSON.stringify(attributes)).not.toContain("token=");
    }).pipe(withMux);
  });

  it.effect("maps a missing text track to NotFound", () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("", { status: 404 }));

    return Effect.gen(function* () {
      const error = yield* Effect.flip(
        Mux.fetchTextTrackVtt({ playbackId: PLAYBACK_ID, trackId: "missing" }),
      );

      expect(error).toMatchObject({
        _tag: "MuxError",
        operation: "fetchTextTrack",
        reason: "NotFound",
        retryable: false,
      });
    }).pipe(withMux);
  });

  it.effect("rejects a webhook with a bad signature", () =>
    Effect.gen(function* () {
      const body = JSON.stringify({ type: "video.asset.deleted", id: "e1", created_at: "now" });

      const error = yield* Effect.flip(Mux.verifyWebhook).pipe(
        Effect.provideService(
          HttpServerRequest.HttpServerRequest,
          webhookRequest(body, `t=${Math.floor(Date.now() / 1000)},v1=deadbeef`),
        ),
      );

      expect(error).toMatchObject({
        _tag: "WebhookSignatureError",
        provider: "mux",
        reason: "SignatureVerificationFailed",
      });
    }).pipe(withMux),
  );

  it.effect("accepts a correctly signed webhook and decodes the event", () =>
    Effect.gen(function* () {
      const body = JSON.stringify({
        type: "video.asset.track.ready",
        id: "event-1",
        created_at: "2026-09-25T00:00:00Z",
        data: { id: "track-1", asset_id: "asset-1", text_source: "generated_vod", status: "ready" },
      });

      const event = yield* Mux.verifyWebhook.pipe(
        Effect.provideService(
          HttpServerRequest.HttpServerRequest,
          webhookRequest(body, signWebhook(body)),
        ),
      );

      expect(event).toMatchObject({
        type: "video.asset.track.ready",
        id: "event-1",
        data: { id: "track-1", asset_id: "asset-1", status: "ready" },
      });
    }).pipe(withMux),
  );
});

describe("MuxTestLayer", () => {
  it.effect("records safe arguments and replays queued failures", () =>
    Effect.gen(function* () {
      const fixture = yield* MuxTest;
      const failure = new MuxError({
        operation: "retrieveAsset",
        reason: "Upstream",
        retryable: true,
        message: "Mux retrieveAsset failed with status 503",
      });

      const asset = yield* Mux.createAssetFromUrl({
        url: "https://signed.example.test/video.mp4?secret=1",
        passthrough: "file-upload-1",
        title: "clip.mp4",
      });
      yield* fixture.failNext("retrieveAsset", failure);
      const failed = yield* Effect.exit(Mux.retrieveAsset(asset.id));
      const retrieved = yield* Mux.retrieveAsset(asset.id);
      const tokens = yield* Mux.signPlayback({ playbackId: PLAYBACK_ID });

      expect(failed).toStrictEqual(Exit.fail(failure));
      expect(retrieved).toEqual(asset);
      expect(tokens.playback).toBe(`token:video:${PLAYBACK_ID}`);
      expect(yield* fixture.calls).toEqual([
        { operation: "createAssetFromUrl", args: { passthrough: "file-upload-1" } },
        { operation: "retrieveAsset", args: { assetId: asset.id } },
        { operation: "retrieveAsset", args: { assetId: asset.id } },
        { operation: "signPlayback", args: { playbackId: PLAYBACK_ID } },
      ]);
    }).pipe(Effect.provide(MuxTestLayer)),
  );
});
