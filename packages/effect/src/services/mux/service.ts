import type {
  CreateAssetFromUrlOptions,
  CreateDirectUploadOptions,
  FetchTextTrackOptions,
  MuxDirectUploadCreated,
  MuxPlaybackTokens,
  SignedThumbnailOptions,
} from "./types";
import {
  FetchHttpClient,
  HttpClient,
  HttpClientResponse,
  HttpServerRequest,
} from "@effect/platform";
import { Mux as MuxClient } from "@mux/mux-node";
import { Clock, Config, Duration, Effect, Redacted, Schema } from "effect";
import { WebhookPayloadError, WebhookSignatureError } from "#errors/index";
import { MuxConfigurationError, type MuxOperation, toMuxError } from "./errors";
import {
  DIRECT_UPLOAD_TIMEOUT_SECONDS,
  MUX_PLAYBACK_TOKEN_TTL,
  newAssetSettings,
} from "./settings";
import {
  makePlaybackSigner,
  staticRenditionUrl,
  textTrackUrl,
  thumbnailClaims,
  thumbnailUrl,
} from "./signing";
import { MuxWebhookEventSchema } from "./webhook";
import { toMuxAsset, toMuxDirectUpload, WireAssetSchema, WireDirectUploadSchema } from "./wire";

const REQUEST_TIMEOUT_MS = 30_000;

const WireDirectUploadCreatedSchema = Schema.Struct({ id: Schema.String, url: Schema.String });

export interface MuxPlaybackTarget {
  readonly playbackId: string;
}

export type FetchThumbnailOptions = Omit<SignedThumbnailOptions, "format">;

const tryMux = <A>(operation: MuxOperation, run: (signal: AbortSignal) => Promise<A>) =>
  Effect.tryPromise({ try: run, catch: toMuxError(operation) });

const decodeWire =
  <A, I>(schema: Schema.Schema<A, I>, operation: MuxOperation) =>
  (value: unknown) =>
    Schema.decodeUnknown(schema)(value).pipe(Effect.mapError(toMuxError(operation)));

const signatureError = (reason: string) => new WebhookSignatureError({ provider: "mux", reason });

const payloadError = (reason: string) => new WebhookPayloadError({ provider: "mux", reason });

export class Mux extends Effect.Service<Mux>()("@reintersect/effect/services/Mux", {
  effect: Effect.gen(function* () {
    const config = yield* Config.all({
      tokenId: Config.string("MUX_TOKEN_ID"),
      tokenSecret: Config.redacted("MUX_TOKEN_SECRET"),
      signingKeyId: Config.string("MUX_SIGNING_KEY_ID"),
      signingPrivateKey: Config.redacted("MUX_SIGNING_PRIVATE_KEY"),
    }).pipe(
      Effect.mapError(
        () => new MuxConfigurationError({ message: "The Mux configuration is unavailable" }),
      ),
    );
    const httpClient = yield* HttpClient.HttpClient;

    const signedUrlClient = HttpClient.withTracerDisabledWhen(httpClient, () => true);
    const client = new MuxClient({
      tokenId: config.tokenId,
      tokenSecret: Redacted.value(config.tokenSecret),
      webhookSecret: null,
      jwtSigningKey: null,
      jwtPrivateKey: null,
      maxRetries: 0,
      timeout: REQUEST_TIMEOUT_MS,
    });

    const sign = makePlaybackSigner(client, {
      keyId: config.signingKeyId,
      privateKey: config.signingPrivateKey,
    });

    const signThumbnail = (options: SignedThumbnailOptions) =>
      sign(options.playbackId, thumbnailClaims(options)).pipe(
        Effect.map((token) => thumbnailUrl(options, token)),
      );

    const getOk = (url: string) =>
      signedUrlClient.get(url).pipe(Effect.flatMap(HttpClientResponse.filterStatusOk));

    const createDirectUpload = Effect.fn("mux.createDirectUpload")(function* (
      options: CreateDirectUploadOptions,
    ) {
      const created = yield* tryMux("createDirectUpload", (signal) =>
        client.video.uploads.create(
          {
            cors_origin: options.corsOrigin,
            timeout: DIRECT_UPLOAD_TIMEOUT_SECONDS,
            new_asset_settings: newAssetSettings(options),
          },
          { signal },
        ),
      ).pipe(Effect.flatMap(decodeWire(WireDirectUploadCreatedSchema, "createDirectUpload")));
      yield* Effect.annotateCurrentSpan("mux.upload_id", created.id);

      return created satisfies MuxDirectUploadCreated;
    });

    const retrieveDirectUpload = Effect.fn("mux.retrieveDirectUpload")(function* (
      uploadId: string,
    ) {
      yield* Effect.annotateCurrentSpan("mux.upload_id", uploadId);

      const upload = yield* tryMux("retrieveDirectUpload", (signal) =>
        client.video.uploads.retrieve(uploadId, { signal }),
      ).pipe(Effect.flatMap(decodeWire(WireDirectUploadSchema, "retrieveDirectUpload")));

      return toMuxDirectUpload(upload);
    });

    const cancelDirectUpload = Effect.fn("mux.cancelDirectUpload")(function* (uploadId: string) {
      yield* Effect.annotateCurrentSpan("mux.upload_id", uploadId);

      yield* tryMux("cancelDirectUpload", (signal) =>
        client.video.uploads.cancel(uploadId, { signal }),
      );
    });

    const createAssetFromUrl = Effect.fn("mux.createAssetFromUrl")(function* (
      options: CreateAssetFromUrlOptions,
    ) {
      const settings = newAssetSettings(options);

      const asset = yield* tryMux("createAsset", (signal) =>
        client.video.assets.create(
          { ...settings, inputs: settings.inputs.map((input) => ({ ...input, url: options.url })) },
          { signal },
        ),
      ).pipe(Effect.flatMap(decodeWire(WireAssetSchema, "createAsset")));
      yield* Effect.annotateCurrentSpan("mux.asset_id", asset.id);

      return toMuxAsset(asset);
    });

    const retrieveAsset = Effect.fn("mux.retrieveAsset")(function* (assetId: string) {
      yield* Effect.annotateCurrentSpan("mux.asset_id", assetId);

      const asset = yield* tryMux("retrieveAsset", (signal) =>
        client.video.assets.retrieve(assetId, { signal }),
      ).pipe(Effect.flatMap(decodeWire(WireAssetSchema, "retrieveAsset")));

      return toMuxAsset(asset);
    });

    const deleteAsset = Effect.fn("mux.deleteAsset")(function* (assetId: string) {
      yield* Effect.annotateCurrentSpan("mux.asset_id", assetId);

      yield* tryMux("deleteAsset", (signal) => client.video.assets.delete(assetId, { signal }));
    });

    const signPlayback = Effect.fn("mux.signPlayback")(function* ({
      playbackId,
    }: MuxPlaybackTarget) {
      yield* Effect.annotateCurrentSpan("mux.playback_id", playbackId);

      const now = yield* Clock.currentTimeMillis;

      const tokens = yield* Effect.all({
        playback: sign(playbackId, { type: "video" }),
        thumbnail: sign(playbackId, { type: "thumbnail" }),
        storyboard: sign(playbackId, { type: "storyboard" }),
      });

      return {
        ...tokens,
        expiresAtMs: now + Duration.toMillis(MUX_PLAYBACK_TOKEN_TTL),
      } satisfies MuxPlaybackTokens;
    });

    const signedThumbnailUrl = Effect.fn("mux.signedThumbnailUrl")(function* (
      options: SignedThumbnailOptions,
    ) {
      yield* Effect.annotateCurrentSpan("mux.playback_id", options.playbackId);

      return yield* signThumbnail(options);
    });

    const signedStaticRenditionUrl = Effect.fn("mux.signedStaticRenditionUrl")(function* ({
      playbackId,
    }: MuxPlaybackTarget) {
      yield* Effect.annotateCurrentSpan("mux.playback_id", playbackId);

      const token = yield* sign(playbackId, { type: "video" });

      return staticRenditionUrl(playbackId, token);
    });

    const fetchTextTrackVtt = Effect.fn("mux.fetchTextTrackVtt")(function* (
      options: FetchTextTrackOptions,
    ) {
      yield* Effect.annotateCurrentSpan({
        "mux.playback_id": options.playbackId,
        "mux.track_id": options.trackId,
      });

      const token = yield* sign(options.playbackId, { type: "video" });

      return yield* getOk(textTrackUrl(options, token)).pipe(
        Effect.flatMap((response) => response.text),
        Effect.mapError(toMuxError("fetchTextTrack")),
      );
    });

    const fetchThumbnailBytes = Effect.fn("mux.fetchThumbnailBytes")(function* (
      options: FetchThumbnailOptions,
    ) {
      yield* Effect.annotateCurrentSpan("mux.playback_id", options.playbackId);

      const url = yield* signThumbnail({ ...options, format: "jpg" });

      const body = yield* getOk(url).pipe(
        Effect.flatMap((response) => response.arrayBuffer),
        Effect.mapError(toMuxError("fetchThumbnail")),
      );

      return new Uint8Array(body);
    });

    const verifyWebhook = Effect.gen(function* () {
      const request = yield* HttpServerRequest.HttpServerRequest;
      const secret = yield* Config.redacted("MUX_WEBHOOK_SECRET").pipe(Effect.orDie);

      const body = yield* request.text.pipe(Effect.mapError(() => payloadError("UnreadableBody")));

      const event = yield* Effect.tryPromise({
        try: () => client.webhooks.unwrap(body, request.headers, Redacted.value(secret)),
        catch: (error) =>
          error instanceof SyntaxError
            ? payloadError("InvalidJson")
            : signatureError("SignatureVerificationFailed"),
      });

      return yield* Schema.decodeUnknown(MuxWebhookEventSchema)(event).pipe(
        Effect.mapError(() => payloadError("PayloadDidNotMatchSchema")),
      );
    }).pipe(Effect.withSpan("mux.verifyWebhook"));

    return {
      createDirectUpload,
      retrieveDirectUpload,
      cancelDirectUpload,
      createAssetFromUrl,
      retrieveAsset,
      deleteAsset,
      signPlayback,
      signedThumbnailUrl,
      signedStaticRenditionUrl,
      fetchTextTrackVtt,
      fetchThumbnailBytes,
      verifyWebhook,
    };
  }),
  dependencies: [FetchHttpClient.layer],
  accessors: true,
}) {}
