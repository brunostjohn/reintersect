import type { LoadedIntegrationBlock } from "./access";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import { AppInteractiveDeliveries } from "#services/apps/delivery/interactive";
import { loadIntegrationBlock } from "./access";
import { currentDate, staleAfterFrom } from "./clock";
import { IntegrationBlockUnavailableError } from "./errors";
import { assetOwnerOf } from "./insert";
import { enqueueBlockCreated, enqueueBlockRemoved } from "./lifecycle";
import { loadBlockInstall, requireBlockDefinition } from "./manifest";
import { prepareBlockRender } from "./render";
import { blockDataOf } from "./rerender";
import { storeBlockRender, toBlockJson } from "./store";
import { assertBlockState } from "./values";

const loadSourceProps = Effect.fn("integrationBlocks.cloneSource")(function* (
  sourceBlockId: string,
) {
  const db = yield* PrismaService;

  const data = yield* db.integrationBlockData
    .findUnique({ where: { blockId: sourceBlockId }, select: { props: true } })
    .pipe(
      Effect.flatMap(Effect.fromNullable),
      Effect.orElseFail(
        () =>
          new IntegrationBlockUnavailableError({ blockId: sourceBlockId, reason: "dataMissing" }),
      ),
    );

  return yield* toBlockJson(data.props);
});

const insertClone = Effect.fn("integrationBlocks.insertClone")(function* (
  block: LoadedIntegrationBlock,
  sourceBlockId: string,
) {
  const deliveries = yield* AppInteractiveDeliveries;

  const props = yield* loadSourceProps(sourceBlockId);
  const definition = yield* requireBlockDefinition({
    appId: block.appId,
    manifest: block.install.version.manifest,
    blockType: block.blockType,
  });
  const creator = Option.fromNullable(block.createdByMemberId);
  const { result } = yield* deliveries.blockInsert({
    installId: block.installId,
    actorMemberId: Option.getOrUndefined(creator),
    data: {
      type: block.blockType,
      props,
      target: {
        conversationId: block.postId ?? undefined,
        circleId: block.teamId ?? undefined,
      },
    },
  });

  yield* assertBlockState(definition, result.state);

  const prepared = yield* prepareBlockRender({
    blockId: block.id,
    organizationId: block.organizationId,
    definition,
    rendered: result,
    creatorMemberId: creator,
    assetOwnerMemberId: assetOwnerOf(block.install, creator),
  });

  return { props, state: result.state, prepared, definition };
});

export interface CompleteClonedBlockOptions {
  readonly blockId: string;
  readonly sourceBlockId: string;
}

export const completeClonedIntegrationBlock = Effect.fn("integrationBlocks.completeClone")(
  function* ({ blockId, sourceBlockId }: CompleteClonedBlockOptions) {
    const db = yield* PrismaService;

    const block = yield* loadIntegrationBlock(blockId);
    const now = yield* currentDate;
    const revision = block.revision + 1;

    yield* insertClone(block, sourceBlockId).pipe(
      Effect.matchEffect({
        onFailure: (error) =>
          Effect.logWarning("Cloned a block the app did not create", {
            blockId,
            reason: error._tag,
          }).pipe(
            Effect.zipRight(
              db.integrationBlock.update({
                where: { id: blockId },
                data: { final: true, reopenable: false, staleAfter: null },
                select: { id: true },
              }),
            ),
          ),
        onSuccess: ({ props, state, prepared, definition }) =>
          db.$transaction(
            Effect.gen(function* () {
              yield* db.integrationBlockData.create({ data: { blockId, props, state } });
              yield* storeBlockRender({
                blockId,
                revision,
                prepared,
                staleAfter: staleAfterFrom(now, definition),
                now,
              });
              yield* enqueueBlockCreated({
                installId: block.installId,
                manifest: block.install.version.manifest,
                block: {
                  id: blockId,
                  blockType: block.blockType,
                  insertSource: block.insertSource,
                  props,
                  state,
                  revision,
                  teamId: block.teamId,
                  postId: block.postId,
                  commentId: block.commentId,
                },
              });
            }),
          ),
      }),
    );
  },
);

export const announceAttachedIntegrationBlock = Effect.fn("integrationBlocks.announceAttached")(
  function* (blockId: string) {
    const block = yield* loadIntegrationBlock(blockId);
    const { props, state } = yield* blockDataOf(block);

    yield* enqueueBlockCreated({
      installId: block.installId,
      manifest: block.install.version.manifest,
      block: {
        id: block.id,
        blockType: block.blockType,
        insertSource: block.insertSource,
        props,
        state,
        revision: block.revision,
        teamId: block.teamId,
        postId: block.postId,
        commentId: block.commentId,
      },
    });
  },
);

export interface AnnounceRemovedBlockOptions {
  readonly blockId: string;
  readonly installId: string;
  readonly blockType: string;
  readonly revision: number;
}

export const announceRemovedIntegrationBlock = Effect.fn("integrationBlocks.announceRemoved")(
  function* ({ blockId, installId, blockType, revision }: AnnounceRemovedBlockOptions) {
    const install = yield* loadBlockInstall(installId);

    yield* enqueueBlockRemoved({
      installId,
      manifest: install.version.manifest,
      block: { id: blockId, blockType, revision },
    });
  },
);
