import type { LoadedIntegrationBlock } from "./access";
import type { IntegrationBlockJsonObject, PreparedIntegrationBlockRender } from "./types";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import { AppInteractiveDeliveries } from "#services/apps/delivery/interactive";
import { currentDate, staleAfterFrom } from "./clock";
import {
  IntegrationBlockFinalError,
  IntegrationBlockUnavailableError,
  IntegrationBlockVersionConflictError,
} from "./errors";
import { assetOwnerOf } from "./insert";
import { requireBlockDefinition } from "./manifest";
import { prepareBlockRender } from "./render";
import { storeBlockRender, toBlockJson } from "./store";
import { assertBlockState } from "./values";

export const blockDataOf = Effect.fn("integrationBlocks.blockData")(function* (
  block: LoadedIntegrationBlock,
) {
  const data = yield* Option.match(Option.fromNullable(block.data), {
    onNone: () =>
      Effect.fail(
        new IntegrationBlockUnavailableError({ blockId: block.id, reason: "dataMissing" }),
      ),
    onSome: Effect.succeed,
  });
  const definition = yield* requireBlockDefinition({
    appId: block.appId,
    manifest: block.install.version.manifest,
    blockType: block.blockType,
  });

  return {
    definition,
    props: yield* toBlockJson(data.props),
    state: yield* toBlockJson(data.state),
    stateVersion: data.stateVersion,
  };
});

export const assertOpen = (block: LoadedIntegrationBlock) =>
  Effect.gen(function* () {
    if (block.removedAt !== null) {
      return yield* new IntegrationBlockUnavailableError({ blockId: block.id, reason: "removed" });
    }
    if (block.final) return yield* new IntegrationBlockFinalError({ blockId: block.id });
  });

interface RenderBlockOptions {
  readonly block: LoadedIntegrationBlock;
  readonly state: IntegrationBlockJsonObject;
  readonly actorMemberId: Option.Option<string>;
}

export const renderBlock = Effect.fn("integrationBlocks.render")(function* ({
  block,
  state,
  actorMemberId,
}: RenderBlockOptions) {
  const deliveries = yield* AppInteractiveDeliveries;

  const { definition, props } = yield* blockDataOf(block);
  const creator = Option.fromNullable(block.createdByMemberId);
  const { result } = yield* deliveries.blockRender({
    installId: block.installId,
    actorMemberId: Option.getOrUndefined(actorMemberId),
    data: {
      block: { id: block.id, type: block.blockType, props, state, revision: block.revision },
      mode: "interactive",
    },
  });

  return yield* prepareBlockRender({
    blockId: block.id,
    organizationId: block.organizationId,
    definition,
    rendered: result,
    creatorMemberId: creator,
    assetOwnerMemberId: assetOwnerOf(block.install, creator),
  });
});

export interface BlockChanges {
  readonly state: Option.Option<IntegrationBlockJsonObject>;
  readonly prepared: Option.Option<PreparedIntegrationBlockRender>;
  readonly final: Option.Option<{ readonly summary: Option.Option<string> }>;
}

const changedConcurrently = Effect.fn("integrationBlocks.changedConcurrently")(function* (
  block: LoadedIntegrationBlock,
) {
  const db = yield* PrismaService;

  const current = yield* db.integrationBlock.findUniqueOrThrow({
    where: { id: block.id },
    select: { revision: true, final: true, removedAt: true },
  });

  yield* assertOpen({ ...block, ...current });

  return yield* new IntegrationBlockVersionConflictError({
    blockId: block.id,
    expectedRevision: block.revision,
    currentRevision: current.revision,
  });
});

export const commitBlockChanges = Effect.fn("integrationBlocks.commitChanges")(function* (
  block: LoadedIntegrationBlock,
  changes: BlockChanges,
) {
  const db = yield* PrismaService;

  const { definition, stateVersion } = yield* blockDataOf(block);
  const now = yield* currentDate;
  const nextRevision = Option.match(changes.prepared, {
    onNone: () => block.revision,
    onSome: () => block.revision + 1,
  });
  const stateWrite = yield* db.integrationBlockData.updateMany({
    where: { blockId: block.id, stateVersion },
    data: Option.match(changes.state, {
      onNone: () => ({ stateVersion }),
      onSome: (state) => ({ state, stateVersion: stateVersion + 1 }),
    }),
  });

  if (stateWrite.count === 0) return yield* changedConcurrently(block);

  const { count } = yield* db.integrationBlock.updateMany({
    where: { id: block.id, revision: block.revision, final: false, removedAt: null },
    data: {
      revision: nextRevision,
      ...Option.match(changes.final, {
        onNone: () => ({}),
        onSome: ({ summary }) => ({
          final: true,
          ...Option.match(summary, { onNone: () => ({}), onSome: (text) => ({ summary: text }) }),
        }),
      }),
    },
  });

  if (count === 0) return yield* changedConcurrently(block);

  yield* Effect.transposeMapOption(changes.prepared, (prepared) =>
    storeBlockRender({
      blockId: block.id,
      revision: nextRevision,
      prepared: Option.match(changes.final, {
        onNone: () => prepared,
        onSome: ({ summary }) => ({
          ...prepared,
          summary: Option.getOrElse(summary, () => prepared.summary),
        }),
      }),
      staleAfter: staleAfterFrom(now, definition),
      now,
    }),
  );

  return { revision: nextRevision };
});

interface RerenderOptions {
  readonly block: LoadedIntegrationBlock;
  readonly state: Option.Option<IntegrationBlockJsonObject>;
  readonly actorMemberId: Option.Option<string>;
}

export const rerenderIntegrationBlock = Effect.fn("integrationBlocks.rerender")(function* ({
  block,
  state,
  actorMemberId,
}: RerenderOptions) {
  const db = yield* PrismaService;

  yield* assertOpen(block);

  const current = yield* blockDataOf(block);
  const nextState = Option.getOrElse(state, () => current.state);

  yield* assertBlockState(current.definition, nextState);

  const prepared = yield* renderBlock({ block, state: nextState, actorMemberId });

  return yield* db.$transaction(
    commitBlockChanges(block, { state, prepared: Option.some(prepared), final: Option.none() }),
  );
});
