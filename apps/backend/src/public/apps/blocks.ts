import type {
  ReintersectAppPrincipal,
  ReintersectAppUpdateBlockPayloadSchema,
} from "@reintersect/api/apps";
import {
  appBlockView,
  IntegrationBlockNotFoundError,
  loadInstallBlock,
  revalidateInstallBlock,
  updateInstallBlockState,
} from "@reintersect/effect/services";
import { Effect, Option } from "effect";
import {
  appResponseInvalid,
  blockDefinitionMissing,
  blockFinal,
  blockNotFound,
  blockStateInvalid,
  blockUnavailable,
  blockVersionConflict,
} from "./blockErrors";
import { requireAppScope } from "./scopes";

export interface AppBlockRequest {
  readonly principal: ReintersectAppPrincipal;
  readonly blockId: string;
}

const requireBlockTarget = ({ principal, blockId }: AppBlockRequest) =>
  Effect.if(principal.kind === "install" || principal.blockId === blockId, {
    onTrue: () => Effect.void,
    onFalse: () => Effect.fail(blockNotFound(blockId)),
  });

export const getAppBlock = Effect.fn("appBlocks.get")(function* (request: AppBlockRequest) {
  yield* requireBlockTarget(request);

  return yield* loadInstallBlock(request.principal.installId, request.blockId).pipe(
    Effect.filterOrFail(
      ({ removedAt }) => removedAt === null,
      () => new IntegrationBlockNotFoundError({ blockId: request.blockId }),
    ),
    Effect.flatMap(appBlockView),
    Effect.catchTags({
      IntegrationBlockNotFoundError: ({ blockId }) => blockNotFound(blockId),
      IntegrationBlockUnavailableError: blockUnavailable,
      IntegrationBlockTypeUnknownError: blockDefinitionMissing,
    }),
  );
});

export interface UpdateAppBlockOptions extends AppBlockRequest {
  readonly payload: typeof ReintersectAppUpdateBlockPayloadSchema.Type;
  readonly mode: "merge" | "replace";
}

export const updateAppBlock = Effect.fn("appBlocks.update")(function* ({
  payload,
  mode,
  ...request
}: UpdateAppBlockOptions) {
  yield* requireBlockTarget(request);
  yield* Effect.when(
    requireAppScope(request.principal, "blocks:write"),
    () => request.principal.kind === "install",
  );

  return yield* updateInstallBlockState({
    installId: request.principal.installId,
    blockId: request.blockId,
    state: payload.state,
    expectedVersion: Option.fromNullable(payload.expectedVersion),
    mode,
  }).pipe(
    Effect.catchTags({
      IntegrationBlockNotFoundError: ({ blockId }) => blockNotFound(blockId),
      IntegrationBlockUnavailableError: blockUnavailable,
      IntegrationBlockFinalError: blockFinal,
      IntegrationBlockVersionConflictError: blockVersionConflict,
      IntegrationBlockStateInvalidError: (failure) => blockStateInvalid(failure, request.blockId),
      IntegrationBlockTypeUnknownError: blockDefinitionMissing,
      IntegrationBlockRenderInvalidError: appResponseInvalid,
      AppDeliveryResponseInvalidError: appResponseInvalid,
    }),
  );
});

export const revalidateAppBlock = Effect.fn("appBlocks.revalidate")(function* (
  request: AppBlockRequest,
) {
  yield* requireBlockTarget(request);

  yield* revalidateInstallBlock(request.principal.installId, request.blockId).pipe(
    Effect.catchTags({
      IntegrationBlockNotFoundError: ({ blockId }) => blockNotFound(blockId),
      IntegrationBlockUnavailableError: blockUnavailable,
      IntegrationBlockFinalError: blockFinal,
      IntegrationBlockVersionConflictError: blockVersionConflict,
      IntegrationBlockStateInvalidError: (failure) => blockStateInvalid(failure, request.blockId),
      IntegrationBlockTypeUnknownError: blockDefinitionMissing,
      IntegrationBlockRenderInvalidError: appResponseInvalid,
      AppDeliveryResponseInvalidError: appResponseInvalid,
    }),
  );
});
