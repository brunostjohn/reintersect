import type { SessionCtx } from "@reintersect/zero/helpers";
import { TransactionService } from "@reintersect/effect/clientServices";
import {
  AnalyticsService,
  blockDefinitionOf,
  computeTallies,
  decodeStoredTree,
  inputNodeOf,
  installAnalyticsKind,
  isUsableAppInstall,
  locateInTree,
  manifestInputOf,
  recordedAnonymously,
  tallyLocationOf,
  treeHasInput,
} from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import { InvalidArgumentException, NotAllowedException } from "@reintersect/zero/effect/errors";
import { visibleAudienceSlots } from "@reintersect/zero/helpers";
import {
  findLockedIntegrationBlock,
  IntegrationBlockIdArgsSchema,
  IntegrationBlockViewerValueSchema,
  integrationBlockClientMutators,
  SetIntegrationBlockViewerValueArgsSchema,
} from "@reintersect/zero/mutations";
import { Array, Clock, Effect, HashSet, Option, Schema } from "effect";
import {
  acceptsViewerValue,
  anonymousInputNode,
  sameViewerValue,
  viewerInputKind,
  viewerSelectedCount,
} from "#apps/blocks/viewerValues";
import { defineServerEffectMutator } from "#zero/effect/server";

const unavailableApp = () =>
  new NotAllowedException({ message: "This app isn't available in this workspace" });

const usableInstall = Effect.fn("integrationBlock.usableInstall.server")(function* (
  installId: string,
) {
  const tx = yield* TransactionService;

  const install = yield* tx
    .run(builder.appInstall.where("id", "=", installId).related("app").related("version").one())
    .pipe(Effect.andThen(Option.fromNullable), Effect.orElseFail(unavailableApp));
  if (!isUsableAppInstall(install)) return yield* unavailableApp();

  return install;
});

const blockSlots = Effect.fn("integrationBlock.blockSlots.server")(function* (blockId: string) {
  const tx = yield* TransactionService;

  const slotRows = yield* tx.run(
    builder.integrationBlockAudienceSlot.where("blockId", "=", blockId),
  );

  return yield* Effect.forEach(slotRows, (slot) =>
    Effect.map(decodeStoredTree(slot.tree), (decoded) => ({ ...slot, tree: decoded })),
  );
});

interface ViewerInputOptions {
  readonly blockId: string;
  readonly tree: unknown;
  readonly input: string;
  readonly ctx: SessionCtx;
}

const viewerInputNode = Effect.fn("integrationBlock.viewerInputNode.server")(function* ({
  blockId,
  tree,
  input,
  ctx,
}: ViewerInputOptions) {
  const tx = yield* TransactionService;

  const publicTree = yield* decodeStoredTree(tree);
  const slots = yield* blockSlots(blockId);
  const visible = yield* tx
    .run(
      visibleAudienceSlots(ctx)(
        builder.integrationBlockAudienceSlot.where("blockId", "=", blockId),
      ),
    )
    .pipe(Effect.map((rows) => HashSet.fromIterable(Array.map(rows, ({ id }) => id))));
  const chain = yield* Option.match(locateInTree(publicTree, slots, treeHasInput(input)), {
    onNone: () =>
      Effect.fail(
        new InvalidArgumentException({
          message: "This block no longer asks for that",
          argumentName: "input",
        }),
      ),
    onSome: Effect.succeed,
  });

  if (!Array.every(chain, ({ id }) => HashSet.has(visible, id))) {
    return yield* new NotAllowedException({ message: "You can't answer this" });
  }

  const owner = Option.getOrElse(Array.last(chain), () => ({ tree: publicTree }));

  return yield* inputNodeOf(owner.tree, input);
});

interface SyncTallyOptions {
  readonly blockId: string;
  readonly tree: unknown;
  readonly input: string;
  readonly anonymous: boolean;
}

const syncInputTallies = Effect.fn("integrationBlock.syncTallies.server")(function* ({
  blockId,
  tree,
  input,
  anonymous,
}: SyncTallyOptions) {
  const tx = yield* TransactionService;

  const publicTree = yield* decodeStoredTree(tree);
  const slots = yield* blockSlots(blockId);
  const location = tallyLocationOf(locateInTree(publicTree, slots, treeHasInput(input)));
  const values = yield* tx.run(
    builder.integrationBlockViewerValue.where("blockId", "=", blockId).where("input", "=", input),
  );
  const existing = yield* tx.run(
    builder.integrationBlockTally.where("blockId", "=", blockId).where("input", "=", input),
  );
  const recordedAnonymous = anonymous || recordedAnonymously(existing);
  const computed = computeTallies(values, recordedAnonymous);
  const kept = HashSet.fromIterable(Array.map(computed, ({ value }) => value));
  const now = yield* Clock.currentTimeMillis;

  yield* Effect.forEach(
    Array.filter(existing, ({ value }) => !HashSet.has(kept, value)),
    ({ value }) => tx.mutate.integrationBlockTally.delete({ blockId, input, value }),
    { discard: true },
  );
  yield* Effect.forEach(
    computed,
    ({ value, count, voters }) =>
      tx.mutate.integrationBlockTally.upsert({
        blockId,
        input,
        value,
        count,
        voters: [...voters],
        ...location,
        updatedAt: now,
      }),
    { discard: true },
  );

  return recordedAnonymous;
});

interface PreviousViewerValueOptions {
  readonly blockId: string;
  readonly input: string;
  readonly memberId: string;
}

const previousViewerValue = Effect.fn("integrationBlock.previousViewerValue.server")(function* ({
  blockId,
  input,
  memberId,
}: PreviousViewerValueOptions) {
  const tx = yield* TransactionService;

  const row = yield* tx.run(
    builder.integrationBlockViewerValue
      .where("blockId", "=", blockId)
      .where("memberId", "=", memberId)
      .where("input", "=", input)
      .one(),
  );

  return Option.flatMap(Option.fromNullable(row), ({ value }) =>
    Schema.decodeUnknownOption(IntegrationBlockViewerValueSchema)(value),
  );
});

export const integrationBlockServerMutators = {
  setViewerValue: defineServerEffectMutator(
    SetIntegrationBlockViewerValueArgsSchema,
    Effect.fn("integrationBlock.setViewerValue.server")(function* ({
      args: { blockId, input, value },
      ctx,
    }) {
      const analytics = yield* AnalyticsService;

      const block = yield* findLockedIntegrationBlock(blockId, ctx);
      const install = yield* usableInstall(block.installId);
      const previous = yield* previousViewerValue({ blockId, input, memberId: ctx.memberId });
      const manifestInput = Option.flatMap(
        blockDefinitionOf(install.version?.manifest, block.blockType),
        (definition) => manifestInputOf(definition, input),
      );

      const answeredNode = yield* Effect.transposeMapOption(Option.fromNullable(value), (answer) =>
        viewerInputNode({ blockId, tree: block.tree, input, ctx }).pipe(
          Effect.filterOrFail(
            (node) => acceptsViewerValue({ node, manifestInput, value: answer }),
            () =>
              new InvalidArgumentException({
                message: "That answer isn't one of the options",
                argumentName: "value",
              }),
          ),
        ),
      );
      yield* integrationBlockClientMutators.setViewerValue.effect({
        args: { blockId, input, value },
        ctx,
      });
      const recordedAnonymous = yield* syncInputTallies({
        blockId,
        tree: block.tree,
        input,
        anonymous:
          Option.exists(manifestInput, ({ anonymous }) => anonymous === true) ||
          Option.exists(answeredNode, anonymousInputNode),
      });
      const current = Option.fromNullable(value);
      const changed = Option.orElse(current, () => previous).pipe(
        Option.filter(() => !sameViewerValue(previous, current)),
      );

      yield* Option.match(changed, {
        onNone: () => Effect.void,
        onSome: (shown) =>
          analytics
            .sessionFromCtx(ctx, { circleId: block.teamId ?? undefined })
            .capture("integration_block_value_set", {
              app_id: block.appId,
              block_id: blockId,
              block_type: block.blockType,
              install_kind: installAnalyticsKind(install.kind),
              input_kind: viewerInputKind(shown),
              cleared: Option.isNone(current),
              selected_count: viewerSelectedCount(current),
              anonymous: recordedAnonymous,
            })
            .pipe(defer),
      });
    }),
  ),
  reopen: defineServerEffectMutator(
    IntegrationBlockIdArgsSchema,
    Effect.fn("integrationBlock.reopen.server")(function* ({ args: { blockId }, ctx }) {
      const tx = yield* TransactionService;

      const block = yield* findLockedIntegrationBlock(blockId, ctx);

      yield* usableInstall(block.installId);
      yield* integrationBlockClientMutators.reopen.effect({ args: { blockId }, ctx });

      const now = yield* Clock.currentTimeMillis;

      yield* tx.mutate.integrationBlock
        .update({ id: blockId, staleAfter: now })
        .pipe(Effect.when(() => block.final));
    }),
  ),
};
