import type {
  ReintersectAppInsertBlockPayloadSchema,
  ReintersectAppInstallPrincipal,
} from "@reintersect/api/apps";
import type { IntegrationBlockSource } from "@reintersect/database/generatedClient";
import type { IntegrationBlockJsonObject } from "@reintersect/effect/services";
import type { JSONContent } from "@tiptap/core";
import type { AppReplyInstall, AppReplyTarget } from "./types";
import { PrismaService } from "@reintersect/database";
import {
  AnalyticsService,
  announceAttachedIntegrationBlock,
  appBlockView,
  insertIntegrationBlock,
  installAnalyticsKind,
  loadIntegrationBlock,
} from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { documentNode, makeIntegrationBlockNode } from "@reintersect/tiptap/isomorphic";
import { Effect, Option } from "effect";
import { appInstallActor } from "#apps/install/actor";
import { internalError } from "#public/errors";
import { announceAppReply } from "./appReplies";
import { appResponseInvalid, blockPropsInvalid, blockTypeUnknown } from "./blockErrors";
import { resolveAppReplyTarget } from "./replyTarget";
import { appendAppReply } from "./replyWriter";
import { requireAppScope } from "./scopes";

interface InsertedBlock {
  readonly id: string;
  readonly blockType: string;
}

interface CaptureApiInsertOptions {
  readonly principal: ReintersectAppInstallPrincipal;
  readonly block: InsertedBlock;
  readonly target: AppReplyTarget;
}

const captureApiInsert = Effect.fn("appBlocks.captureInsert")(function* ({
  principal,
  block,
  target,
}: CaptureApiInsertOptions) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  const install = yield* db.appInstall.findUnique({
    where: { id: principal.installId },
    select: { kind: true, installedByMember: { select: { id: true, userId: true } } },
  });

  const installer = Option.flatMap(Option.fromNullable(install), ({ kind, installedByMember }) =>
    Option.map(Option.fromNullable(installedByMember), (member) => ({ kind, member })),
  );

  yield* Effect.transposeMapOption(installer, ({ kind, member }) =>
    analytics
      .forSubject({
        userId: member.userId,
        memberId: member.id,
        orgId: principal.workspaceId,
        circleId: target.teamId,
      })
      .capture("integration_block_inserted", {
        app_id: principal.appId,
        block_id: block.id,
        block_type: block.blockType,
        install_kind: installAnalyticsKind(kind),
        source: "api",
        host: "reply",
      }),
  );
});

const placedBlockMissing = () => internalError("The inserted block could not be read back.");

export interface PlaceAppBlockReplyOptions {
  readonly install: AppReplyInstall;
  readonly target: AppReplyTarget;
  readonly block: { readonly type: string; readonly props: IntegrationBlockJsonObject };
  readonly leading: ReadonlyArray<JSONContent>;
  readonly creatorMemberId: Option.Option<string>;
  readonly insertSource: IntegrationBlockSource;
}

export const placeAppBlockReply = Effect.fn("appBlocks.placeReply")(function* ({
  install,
  target,
  block,
  leading,
  creatorMemberId,
  insertSource,
}: PlaceAppBlockReplyOptions) {
  const inserted = yield* insertIntegrationBlock({
    organizationId: install.workspaceId,
    installId: install.installId,
    blockType: block.type,
    props: block.props,
    teamId: target.teamId,
    target: {
      circleId: target.teamId,
      ...(target.postId === null ? {} : { conversationId: target.postId }),
    },
    creatorMemberId,
    insertSource,
    requireInsertable: false,
  });
  const actor = yield* appInstallActor(install.installId);
  const content = documentNode([
    ...leading,
    makeIntegrationBlockNode({
      blockId: inserted.id,
      appId: inserted.appId,
      blockType: inserted.blockType,
      title: inserted.title,
      summary: inserted.summary,
    }),
  ]);
  const reply = yield* appendAppReply({
    target,
    actorId: actor.id,
    content,
    claimBlockId: Option.some(inserted.id),
  });

  yield* announceAppReply({ reply, target, actorId: actor.id, content });
  yield* announceAttachedIntegrationBlock(inserted.id).pipe(
    logAndIgnoreFailure({
      label: "Announcing an app block failed",
      context: { blockId: inserted.id },
    }),
  );

  return { block: inserted, reply };
});

export interface InsertAppBlockOptions {
  readonly principal: ReintersectAppInstallPrincipal;
  readonly payload: typeof ReintersectAppInsertBlockPayloadSchema.Type;
}

export const insertAppBlock = Effect.fn("appBlocks.insert")(function* ({
  principal,
  payload,
}: InsertAppBlockOptions) {
  yield* requireAppScope(principal, "blocks:write");

  const target = yield* resolveAppReplyTarget(principal, payload);
  const placed = yield* placeAppBlockReply({
    install: principal,
    target,
    block: { type: payload.type, props: payload.props },
    leading: [],
    creatorMemberId: Option.none(),
    insertSource: "Api",
  }).pipe(
    Effect.catchTags({
      IntegrationBlockTypeUnknownError: blockTypeUnknown,
      IntegrationBlockPropsInvalidError: blockPropsInvalid,
      IntegrationBlockStateInvalidError: appResponseInvalid,
      IntegrationBlockRenderInvalidError: appResponseInvalid,
      AppDeliveryResponseInvalidError: appResponseInvalid,
      IntegrationBlockNotFoundError: () => internalError("The block could not be placed."),
    }),
  );

  yield* captureApiInsert({ principal, block: placed.block, target }).pipe(
    logAndIgnoreFailure({ label: "Capturing an app block insert failed", context: {} }),
  );

  return yield* loadIntegrationBlock(placed.block.id).pipe(
    Effect.flatMap(appBlockView),
    Effect.catchTags({
      IntegrationBlockNotFoundError: placedBlockMissing,
      IntegrationBlockUnavailableError: placedBlockMissing,
      IntegrationBlockTypeUnknownError: placedBlockMissing,
    }),
  );
});
