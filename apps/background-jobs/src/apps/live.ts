import { FetchHttpClient } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import {
  AppDevRelayLive,
  AppHostedRoutesLive,
  AppInteractiveDeliveries,
  AppReferences,
  AppTokenIssuer,
  IntegrationBlockAssetStoreLive,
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
import { Array, Effect, HashMap, Layer } from "effect";
import { IntegrationBlockNotifierLayer } from "#apps/notifier";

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
