import type { RedisError } from "@reintersect/effect/errors";
import type { AddJobError, CreateQueueError, GetQueueError } from "#exports/errors/index";
import { FetchHttpClient } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import {
  AppDevRelayLive,
  AppHostedRoutesLive,
  AppInteractiveDeliveries,
  AppReferences,
  AppTokenIssuer,
  IntegrationBlockAssetStoreLive,
  IntegrationBlockImageTransforms,
  IntegrationBlockRenderInvalidError,
  IntegrationBlockUi,
  IntegrationReferenceBlockInvalidError,
  IntegrationReferenceBlocks,
  LinkFetcher,
  LivePrismaLayer,
  RedisClientService,
  rewriteBlockImages,
  S3Service,
} from "@reintersect/effect/services";
import {
  BLOCK_UI_LIMITS,
  blockUiText,
  collectActionRefs,
  validateBlockUiDocument,
} from "@reintersect/tiptap/isomorphic/blockUi";
import { Array, type ConfigError, Effect, HashMap, Layer } from "effect";
import { IntegrationBlockNotifierLayer } from "#apps/notifier";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { ImageTransformSchedulerLive } from "#services/imageTransformScheduler";
import { ImageTransformScheduler } from "#services/imageTransformScheduling";

const PrismaLayer = PrismaService.Default.pipe(Layer.provide(LivePrismaLayer));

const AppTransportDependencies = Layer.mergeAll(
  PrismaLayer,
  FetchHttpClient.layer,
  AppDevRelayLive.pipe(Layer.provide(RedisClientService.Default)),
  AppHostedRoutesLive.pipe(Layer.provide(PrismaLayer)),
);

export const IntegrationBlockUiLive = Layer.succeed(IntegrationBlockUi, {
  validate: (json, { stored }) =>
    validateBlockUiDocument(json, { stored }).pipe(
      Effect.mapError(
        ({ reason, path, message }) =>
          new IntegrationBlockRenderInvalidError({ reason, path, message }),
      ),
    ),
  actionRefs: collectActionRefs,
  text: (tree) => blockUiText(tree),
  actionArgsMaxBytes: BLOCK_UI_LIMITS.actionArgsBytes,
});

const IntegrationBlockImageTransformsLive: Layer.Layer<
  IntegrationBlockImageTransforms,
  ConfigError.ConfigError | CreateQueueError | RedisError
> = Layer.effect(
  IntegrationBlockImageTransforms,
  Effect.gen(function* () {
    const scheduler = yield* ImageTransformScheduler;

    return {
      schedule: (fileUploadId: string) => {
        const logEnqueueFailure = ({ _tag }: AddJobError | GetQueueError) =>
          Effect.logWarning("Could not schedule an integration block image transform", {
            fileUploadId,
            cause: _tag,
          });

        return scheduler
          .scheduleTransform({ _tag: "file", fileUploadId })
          .pipe(
            Effect.catchTags({ AddJobError: logEnqueueFailure, GetQueueError: logEnqueueFailure }),
          );
      },
    };
  }),
).pipe(Layer.provide(ImageTransformSchedulerLive), Layer.provide(BackgroundJobs.Default));

export const IntegrationBlocksLayer = Layer.mergeAll(
  AppInteractiveDeliveries.Default,
  AppTokenIssuer.Default,
  IntegrationBlockUiLive,
  IntegrationBlockAssetStoreLive,
  IntegrationBlockNotifierLayer,
).pipe(
  Layer.provide(
    Layer.mergeAll(
      AppTransportDependencies,
      S3Service.Default,
      LinkFetcher.Default.pipe(Layer.provide(FetchHttpClient.layer)),
      IntegrationBlockImageTransformsLive,
    ),
  ),
);

export const IntegrationReferenceBlocksLive = Layer.succeed(IntegrationReferenceBlocks, {
  project: (tree) =>
    validateBlockUiDocument(tree).pipe(
      Effect.flatMap((rendered) =>
        validateBlockUiDocument(rewriteBlockImages(rendered, HashMap.empty()), { stored: true }),
      ),
      Effect.map((document) => ({
        block: document,
        text: blockUiText(document),
        actionRefs: collectActionRefs(document),
      })),
      Effect.mapError(
        ({ issues }) =>
          new IntegrationReferenceBlockInvalidError({
            reasons: Array.dedupe(Array.map(issues, ({ reason }) => reason)),
          }),
      ),
    ),
});

export const AppReferencesLayer = AppReferences.Default.pipe(
  Layer.provide(Layer.merge(AppTransportDependencies, IntegrationReferenceBlocksLive)),
);
