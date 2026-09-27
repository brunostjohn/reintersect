import type { MuxAsset, MuxDirectUpload, MuxWebhookEvent } from "#services/mux/index";
import { Array, Clock, Context, Duration, Effect, HashMap, Layer, Option, Ref } from "effect";
import { WebhookSignatureError } from "#errors/index";
import { MUX_PLAYBACK_TOKEN_TTL, Mux, MuxError, type MuxOperation } from "#services/mux/index";

type MuxService = Parameters<typeof Mux.make>[0];

export type MuxTestOperation = Exclude<keyof MuxService, "verifyWebhook">;

export interface MuxRecordedCall {
  readonly operation: MuxTestOperation;
  readonly args: Readonly<Record<string, string | number>>;
}

export interface MuxTestService {
  readonly calls: Effect.Effect<ReadonlyArray<MuxRecordedCall>>;
  readonly setAsset: (asset: MuxAsset) => Effect.Effect<void>;
  readonly setUpload: (upload: MuxDirectUpload) => Effect.Effect<void>;
  readonly setVtt: (playbackId: string, trackId: string, body: string) => Effect.Effect<void>;
  readonly failNext: (operation: MuxTestOperation, error: MuxError) => Effect.Effect<void>;
  readonly setWebhookEvent: (event: MuxWebhookEvent) => Effect.Effect<void>;
}

export class MuxTest extends Context.Tag("@reintersect/effect/testFixtures/mux")<
  MuxTest,
  MuxTestService
>() {}

interface MuxTestStateService {
  readonly calls: Ref.Ref<ReadonlyArray<MuxRecordedCall>>;
  readonly assets: Ref.Ref<HashMap.HashMap<string, MuxAsset>>;
  readonly uploads: Ref.Ref<HashMap.HashMap<string, MuxDirectUpload>>;
  readonly vtt: Ref.Ref<HashMap.HashMap<string, string>>;
  readonly failures: Ref.Ref<HashMap.HashMap<MuxTestOperation, MuxError>>;
  readonly webhookEvent: Ref.Ref<Option.Option<MuxWebhookEvent>>;
  readonly sequence: Ref.Ref<number>;
}

class MuxTestState extends Context.Tag("@reintersect/effect/testFixtures/MuxTestState")<
  MuxTestState,
  MuxTestStateService
>() {}

const MuxTestStateLive = Layer.effect(
  MuxTestState,
  Effect.all({
    calls: Ref.make<ReadonlyArray<MuxRecordedCall>>(Array.empty()),
    assets: Ref.make(HashMap.empty<string, MuxAsset>()),
    uploads: Ref.make(HashMap.empty<string, MuxDirectUpload>()),
    vtt: Ref.make(HashMap.empty<string, string>()),
    failures: Ref.make(HashMap.empty<MuxTestOperation, MuxError>()),
    webhookEvent: Ref.make(Option.none<MuxWebhookEvent>()),
    sequence: Ref.make(0),
  }),
);

const vttKey = (playbackId: string, trackId: string) => `${playbackId}/${trackId}`;

const testToken = (type: "video" | "thumbnail" | "storyboard", playbackId: string) =>
  `token:${type}:${playbackId}`;

const notFound = (operation: MuxOperation) =>
  new MuxError({
    operation,
    reason: "NotFound",
    retryable: false,
    message: `Mux ${operation} found nothing to act on`,
  });

const MuxTestLive = Layer.effect(
  MuxTest,
  Effect.gen(function* () {
    const state = yield* MuxTestState;

    return {
      calls: Ref.get(state.calls),
      setAsset: (asset) => Ref.update(state.assets, HashMap.set(asset.id, asset)),
      setUpload: (upload) => Ref.update(state.uploads, HashMap.set(upload.id, upload)),
      setVtt: (playbackId, trackId, body) =>
        Ref.update(state.vtt, HashMap.set(vttKey(playbackId, trackId), body)),
      failNext: (operation, error) => Ref.update(state.failures, HashMap.set(operation, error)),
      setWebhookEvent: (event) => Ref.set(state.webhookEvent, Option.some(event)),
    } satisfies MuxTestService;
  }),
);

const MuxTestService = Layer.effect(
  Mux,
  Effect.gen(function* () {
    const state = yield* MuxTestState;

    const step = (operation: MuxTestOperation, args: MuxRecordedCall["args"]) =>
      Ref.update(state.calls, Array.append({ operation, args })).pipe(
        Effect.zipRight(
          Ref.modify(state.failures, (failures) => [
            HashMap.get(failures, operation),
            HashMap.remove(failures, operation),
          ]),
        ),
        Effect.flatMap(Option.match({ onNone: () => Effect.void, onSome: Effect.fail })),
      );

    const nextId = (prefix: string) =>
      Ref.updateAndGet(state.sequence, (value) => value + 1).pipe(
        Effect.map((value) => `${prefix}-${value}`),
      );

    const findAsset = (operation: MuxOperation, assetId: string) =>
      Ref.get(state.assets).pipe(
        Effect.flatMap((assets) => HashMap.get(assets, assetId)),
        Effect.orElseFail(() => notFound(operation)),
      );

    const service = {
      createDirectUpload: ({ passthrough, corsOrigin }) =>
        step("createDirectUpload", { passthrough, corsOrigin }).pipe(
          Effect.zipRight(nextId("upload")),
          Effect.map(
            (id): MuxDirectUpload => ({ id, status: "waiting", assetId: null, passthrough }),
          ),
          Effect.tap((upload) => Ref.update(state.uploads, HashMap.set(upload.id, upload))),
          Effect.map(({ id }) => ({ id, url: `https://storage.mux.test/uploads/${id}` })),
        ),
      retrieveDirectUpload: (uploadId) =>
        step("retrieveDirectUpload", { uploadId }).pipe(
          Effect.zipRight(Ref.get(state.uploads)),
          Effect.flatMap((uploads) => HashMap.get(uploads, uploadId)),
          Effect.orElseFail(() => notFound("retrieveDirectUpload")),
        ),
      cancelDirectUpload: (uploadId) =>
        step("cancelDirectUpload", { uploadId }).pipe(
          Effect.zipRight(
            Ref.update(
              state.uploads,
              HashMap.modify(uploadId, (upload) => ({ ...upload, status: "cancelled" as const })),
            ),
          ),
        ),
      createAssetFromUrl: ({ passthrough }) =>
        step("createAssetFromUrl", { passthrough }).pipe(
          Effect.zipRight(nextId("asset")),
          Effect.map(
            (id): MuxAsset => ({
              id,
              status: "preparing",
              passthrough,
              uploadId: null,
              signedPlaybackId: null,
              durationMs: null,
              aspectRatio: null,
              resolutionTier: null,
              errorType: null,
              tracks: [],
              staticRenditionStatus: "pending",
            }),
          ),
          Effect.tap((asset) => Ref.update(state.assets, HashMap.set(asset.id, asset))),
        ),
      retrieveAsset: (assetId) =>
        step("retrieveAsset", { assetId }).pipe(
          Effect.zipRight(findAsset("retrieveAsset", assetId)),
        ),
      deleteAsset: (assetId) =>
        step("deleteAsset", { assetId }).pipe(
          Effect.zipRight(Ref.update(state.assets, HashMap.remove(assetId))),
        ),
      signPlayback: ({ playbackId }) =>
        step("signPlayback", { playbackId }).pipe(
          Effect.zipRight(Clock.currentTimeMillis),
          Effect.map((now) => ({
            playback: testToken("video", playbackId),
            thumbnail: testToken("thumbnail", playbackId),
            storyboard: testToken("storyboard", playbackId),
            expiresAtMs: now + Duration.toMillis(MUX_PLAYBACK_TOKEN_TTL),
          })),
        ),
      signedThumbnailUrl: ({ playbackId, timeSeconds, width, format }) =>
        step("signedThumbnailUrl", { playbackId, timeSeconds, width }).pipe(
          Effect.as(
            `https://image.mux.com/${playbackId}/thumbnail.${format}?token=${testToken("thumbnail", playbackId)}`,
          ),
        ),
      signedStaticRenditionUrl: ({ playbackId }) =>
        step("signedStaticRenditionUrl", { playbackId }).pipe(
          Effect.as(
            `https://stream.mux.com/${playbackId}/highest.mp4?token=${testToken("video", playbackId)}`,
          ),
        ),
      fetchTextTrackVtt: ({ playbackId, trackId }) =>
        step("fetchTextTrackVtt", { playbackId, trackId }).pipe(
          Effect.zipRight(Ref.get(state.vtt)),
          Effect.flatMap((bodies) => HashMap.get(bodies, vttKey(playbackId, trackId))),
          Effect.orElseFail(() => notFound("fetchTextTrack")),
        ),
      fetchThumbnailBytes: ({ playbackId, timeSeconds, width }) =>
        step("fetchThumbnailBytes", { playbackId, timeSeconds, width }).pipe(
          Effect.as(new TextEncoder().encode(`thumbnail:${playbackId}:${timeSeconds}:${width}`)),
        ),
      verifyWebhook: Ref.get(state.webhookEvent).pipe(
        Effect.flatten,
        Effect.orElseFail(
          () => new WebhookSignatureError({ provider: "mux", reason: "NoWebhookEventSet" }),
        ),
      ),
    } satisfies MuxService;

    return Mux.make(service);
  }),
);

export const MuxTestLayer = Layer.mergeAll(MuxTestLive, MuxTestService).pipe(
  Layer.provide(MuxTestStateLive),
);
