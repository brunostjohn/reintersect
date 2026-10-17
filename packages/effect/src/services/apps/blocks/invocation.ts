import type { IntegrationBlockActor, LoadedIntegrationBlock } from "./access";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Match, Schema } from "effect";
import { ConnectCircleReadOnlyError } from "#errors/connect";
import {
  AppDeliveryInstallUnavailableError,
  AppDevServerOfflineError,
  AppEndpointBlockedError,
  AppEndpointMissingError,
  AppHostedRuntimeUnavailableError,
  AppInstallConfigUnreadableError,
  AppSigningKeyUnavailableError,
} from "#services/apps/delivery/errors";
import { isUsableAppInstall } from "#services/apps/registry/installStatus";
import { assertBlockAudience, authorizeIntegrationBlock, loadIntegrationBlock } from "./access";
import {
  IntegrationBlockFinalError,
  IntegrationBlockForbiddenError,
  IntegrationBlockNotFoundError,
  IntegrationBlockStaleError,
  IntegrationBlockTypeUnknownError,
  IntegrationBlockUnavailableError,
  IntegrationBlockVersionConflictError,
} from "./errors";
import { IntegrationBlockUi } from "./render";
import { assertOpen } from "./rerender";
import { toBlockJson } from "./store";

export interface AuthorizeInvocationOptions {
  readonly blockId: string;
  readonly revision: number;
  readonly ref: string;
  readonly actor: IntegrationBlockActor;
}

const isOwnDevPreview = Effect.fn("integrationBlocks.isOwnDevPreview")(function* (
  block: LoadedIntegrationBlock,
  actor: IntegrationBlockActor,
) {
  const db = yield* PrismaService;

  if (block.createdByMemberId !== actor.memberId) return false;

  const install = yield* db.appInstall.findUnique({
    where: { id: block.install.id },
    select: { kind: true },
  });

  return install?.kind === "DevMember";
});

export const authorizeInvocation = Effect.fn("integrationBlocks.authorizeInvocation")(function* ({
  blockId,
  revision,
  ref,
  actor,
}: AuthorizeInvocationOptions) {
  const db = yield* PrismaService;
  const ui = yield* IntegrationBlockUi;

  yield* Effect.annotateCurrentSpan({ "integration_block.id": blockId });

  const block = yield* loadIntegrationBlock(blockId);
  const viewer = yield* authorizeIntegrationBlock(block, actor);

  yield* assertOpen(block);

  if (!isUsableAppInstall(block.install)) {
    return yield* new IntegrationBlockUnavailableError({ blockId, reason: "installInactive" });
  }
  if (
    block.postId === null &&
    block.commentId === null &&
    block.messageId === null &&
    block.invocationId === null &&
    !(yield* isOwnDevPreview(block, actor))
  ) {
    return yield* new IntegrationBlockUnavailableError({ blockId, reason: "pending" });
  }

  const stale = new IntegrationBlockStaleError({ blockId, revision: block.revision });

  if (block.revision !== revision) return yield* stale;

  const action = yield* db.integrationBlockActionRef
    .findUnique({
      where: { blockId_revision_ref: { blockId, revision, ref } },
      select: { name: true, args: true },
    })
    .pipe(
      Effect.flatMap(Effect.fromNullable),
      Effect.orElseFail(() => stale),
    );

  yield* assertBlockAudience({
    block,
    viewer,
    contains: (tree) => Array.contains(ui.actionRefs(tree), ref),
  });

  return { block, action: { name: action.name, args: yield* toBlockJson(action.args) } };
});

const isForbidden = Schema.is(
  Schema.Union(
    IntegrationBlockNotFoundError,
    IntegrationBlockForbiddenError,
    ConnectCircleReadOnlyError,
  ),
);

const isStale = Schema.is(
  Schema.Union(IntegrationBlockStaleError, IntegrationBlockVersionConflictError),
);

const isUnavailable = Schema.is(
  Schema.Union(
    IntegrationBlockUnavailableError,
    IntegrationBlockTypeUnknownError,
    AppDeliveryInstallUnavailableError,
    AppEndpointMissingError,
    AppEndpointBlockedError,
    AppDevServerOfflineError,
    AppHostedRuntimeUnavailableError,
    AppSigningKeyUnavailableError,
    AppInstallConfigUnreadableError,
  ),
);

const isUninstalled = (failure: unknown) =>
  Match.value(failure).pipe(
    Match.when(
      Schema.is(IntegrationBlockUnavailableError),
      ({ reason }) => reason === "installInactive",
    ),
    Match.when(
      Schema.is(AppDeliveryInstallUnavailableError),
      ({ reason }) => reason !== "NotFound",
    ),
    Match.orElse(() => false),
  );

export const dispatchFailureReason = (failure: unknown) =>
  Match.value(failure).pipe(
    Match.when(isForbidden, () => "forbidden" as const),
    Match.when(Schema.is(IntegrationBlockFinalError), () => "closed" as const),
    Match.when(isStale, () => "stale" as const),
    Match.when(isUnavailable, () => "unavailable" as const),
    Match.orElse(() => "failed" as const),
  );

export const memberDispatchFailureReason = (failure: unknown) =>
  Match.value(failure).pipe(
    Match.when(isUninstalled, () => "uninstalled" as const),
    Match.orElse(dispatchFailureReason),
  );

export type IntegrationBlockDispatchFailureReason = ReturnType<typeof memberDispatchFailureReason>;
