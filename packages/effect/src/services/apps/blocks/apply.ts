import type { ReintersectAppBlockActionResultSchema } from "@reintersect/api/apps";
import type { LoadedIntegrationBlock } from "./access";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option, Struct } from "effect";
import { loadIntegrationBlock } from "./access";
import { assetOwnerOf } from "./insert";
import { prepareBlockRender } from "./render";
import { blockDataOf, commitBlockChanges, rerenderIntegrationBlock } from "./rerender";
import { assertBlockState } from "./values";

export type IntegrationBlockActionResult = typeof ReintersectAppBlockActionResultSchema.Type;

const READ_ONLY_IGNORED_CHANGES = [
  "state",
  "tree",
  "actions",
  "final",
  "notify",
  "revalidate",
] as const;

export interface ReadOnlyActionResultOptions {
  readonly blockId: string;
  readonly action: string;
  readonly result: IntegrationBlockActionResult;
}

export const readOnlyActionResult = Effect.fn("integrationBlocks.readOnlyActionResult")(function* ({
  blockId,
  action,
  result,
}: ReadOnlyActionResultOptions) {
  const ignored = Array.filter(READ_ONLY_IGNORED_CHANGES, (change) => result[change] !== undefined);

  yield* Effect.logWarning("Ignored changes returned by a read-only block action", {
    blockId,
    action,
    ignored,
  }).pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(ignored)));

  return Struct.omit(result, ...READ_ONLY_IGNORED_CHANGES);
});

export const applyActionResult = Effect.fn("integrationBlocks.applyActionResult")(function* (
  block: LoadedIntegrationBlock,
  result: IntegrationBlockActionResult,
) {
  const db = yield* PrismaService;

  const { definition } = yield* blockDataOf(block);
  const state = Option.fromNullable(result.state);

  yield* Effect.transposeMapOption(state, (next) => assertBlockState(definition, next));

  const creator = Option.fromNullable(block.createdByMemberId);
  const rendered = Option.all({
    tree: Option.fromNullable(result.tree),
    actions: Option.fromNullable(result.actions),
  });
  const prepared = yield* Effect.transposeMapOption(rendered, (output) =>
    prepareBlockRender({
      blockId: block.id,
      organizationId: block.organizationId,
      definition,
      rendered: output,
      creatorMemberId: creator,
      assetOwnerMemberId: assetOwnerOf(block.install, creator),
    }),
  );
  const final = Option.map(Option.fromNullable(result.final), ({ summary }) => ({
    summary: Option.fromNullable(summary),
  }));
  const changed = Option.isSome(state) || Option.isSome(prepared) || Option.isSome(final);

  yield* db
    .$transaction(commitBlockChanges(block, { state, prepared, final }))
    .pipe(Effect.when(() => changed));

  return {
    rendered: Option.isSome(prepared),
    final: Option.isSome(final),
    rerender:
      Option.isNone(final) &&
      Option.isNone(prepared) &&
      (Option.isSome(state) || result.revalidate === true),
  };
});

export const rerenderAfterAction = Effect.fn("integrationBlocks.rerenderAfterAction")(function* (
  blockId: string,
  actorMemberId: string,
) {
  const block = yield* loadIntegrationBlock(blockId);

  yield* rerenderIntegrationBlock({
    block,
    state: Option.none(),
    actorMemberId: Option.some(actorMemberId),
  });
});
