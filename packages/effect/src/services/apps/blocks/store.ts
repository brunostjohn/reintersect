import type { IntegrationBlockSource } from "@reintersect/database/generatedClient";
import type { IntegrationBlockJsonObject, PreparedIntegrationBlockRender } from "./types";
import { ReintersectAppJsonObjectSchema } from "@reintersect/api/apps";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option, Schema } from "effect";
import { relinkBlockTallies } from "./tallies";

export const toBlockJson = (value: unknown) =>
  Schema.decodeUnknown(ReintersectAppJsonObjectSchema)(value).pipe(Effect.orDie);

interface RenderChildrenOptions {
  readonly blockId: string;
  readonly revision: number;
  readonly prepared: PreparedIntegrationBlockRender;
}

const writeRenderChildren = Effect.fn("integrationBlocks.writeRenderChildren")(function* ({
  blockId,
  revision,
  prepared,
}: RenderChildrenOptions) {
  const db = yield* PrismaService;

  yield* Effect.forEach(
    prepared.slots,
    (slot) =>
      toBlockJson(slot.tree).pipe(
        Effect.flatMap((tree) =>
          db.integrationBlockAudienceSlot.create({
            data: {
              blockId,
              slot: slot.slot,
              kind: slot.kind,
              creatorMemberId: slot.creatorMemberId,
              tree,
              treeText: slot.treeText,
              revision,
              members: { create: Array.map(slot.memberIds, (memberId) => ({ memberId })) },
            },
            select: { id: true },
          }),
        ),
      ),
    { discard: true },
  );
  yield* db.integrationBlockActionRef
    .createMany({
      data: Array.map(prepared.actionRefs, ({ ref, name, args }) => ({
        blockId,
        revision,
        ref,
        name,
        args,
      })),
    })
    .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(prepared.actionRefs)));
});

interface CreateBlockRowOptions {
  readonly id: string;
  readonly install: {
    readonly id: string;
    readonly appId: string;
    readonly organizationId: string;
  };
  readonly blockType: string;
  readonly teamId: string | null;
  readonly props: IntegrationBlockJsonObject;
  readonly state: IntegrationBlockJsonObject;
  readonly prepared: PreparedIntegrationBlockRender;
  readonly reopenable: boolean;
  readonly staleAfter: Option.Option<Date>;
  readonly createdByMemberId: Option.Option<string>;
  readonly insertSource: IntegrationBlockSource;
  readonly now: Date;
}

export const createBlockRow = Effect.fn("integrationBlocks.createRow")(function* ({
  id,
  install,
  blockType,
  teamId,
  props,
  state,
  prepared,
  reopenable,
  staleAfter,
  createdByMemberId,
  insertSource,
  now,
}: CreateBlockRowOptions) {
  const db = yield* PrismaService;

  const tree = yield* toBlockJson(prepared.tree);

  yield* db.integrationBlock.create({
    data: {
      id,
      appId: install.appId,
      installId: install.id,
      organizationId: install.organizationId,
      teamId,
      blockType,
      tree,
      treeText: prepared.treeText,
      summary: prepared.summary,
      revision: 0,
      catalogVersion: prepared.tree.attrs.catalog,
      reopenable,
      renderedAt: now,
      staleAfter: Option.getOrNull(staleAfter),
      createdByMemberId: Option.getOrNull(createdByMemberId),
      insertSource,
      data: { create: { props, state } },
    },
    select: { id: true },
  });
  yield* writeRenderChildren({ blockId: id, revision: 0, prepared });
});

interface StoreRenderOptions {
  readonly blockId: string;
  readonly revision: number;
  readonly prepared: PreparedIntegrationBlockRender;
  readonly staleAfter: Option.Option<Date>;
  readonly now: Date;
}

export const storeBlockRender = Effect.fn("integrationBlocks.storeRender")(function* ({
  blockId,
  revision,
  prepared,
  staleAfter,
  now,
}: StoreRenderOptions) {
  const db = yield* PrismaService;

  const tree = yield* toBlockJson(prepared.tree);

  yield* db.integrationBlockAudienceSlot.deleteMany({ where: { blockId } });
  yield* db.integrationBlockActionRef.deleteMany({ where: { blockId } });
  yield* writeRenderChildren({ blockId, revision, prepared });
  yield* relinkBlockTallies(blockId, prepared.tree);
  yield* db.integrationBlock.update({
    where: { id: blockId },
    data: {
      tree,
      treeText: prepared.treeText,
      summary: prepared.summary,
      revision,
      catalogVersion: prepared.tree.attrs.catalog,
      renderedAt: now,
      staleAfter: Option.getOrNull(staleAfter),
    },
    select: { id: true },
  });
});
