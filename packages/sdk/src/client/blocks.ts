import type { AnyBlockDef, BlockPatch, BlockReplacement } from "#app/blockBase";
import type { BlockInsertInput, BlockQueryInput, BlockUpdateWhereInput } from "./inputTypes";
import type { StateEncoding } from "./state";
import type { AppClientContext, RuntimeBlockClient } from "./types";
import { Effect } from "effect";
import { appRequest } from "./request";
import { retryRead } from "./retry";
import {
  encodeBlockState,
  encodeStateMatch,
  jsonObject,
  requireBlockType,
  typedBlock,
} from "./state";
import { withTarget } from "./targets";

const statePayload = Effect.fn("ReintersectAppClient.statePayload")(function* (
  block: AnyBlockDef,
  write: BlockPatch<AnyBlockDef> | BlockReplacement<AnyBlockDef>,
  encoding: StateEncoding,
) {
  const state = yield* encodeBlockState(block, write.state, { encoding, field: "state" });

  return {
    state,
    ...(write.expectedVersion === undefined ? {} : { expectedVersion: write.expectedVersion }),
  };
});

export const makeBlockOperations = (context: AppClientContext) =>
  ({
    insert: Effect.fn("ReintersectAppClient.blocks.insert")(function* <T extends AnyBlockDef>(
      block: T,
      input: BlockInsertInput<T>,
    ) {
      const props = yield* jsonObject(input.props, "props");
      const inserted = yield* appRequest(context, {
        group: "blocks",
        operation: "blocks.insert",
        send: (client) => client.insert(withTarget(input, { type: block.type, props })),
      });

      return yield* typedBlock(block, inserted);
    }),
    get: Effect.fn("ReintersectAppClient.blocks.get")(function* <T extends AnyBlockDef>(
      block: T,
      blockId: string,
    ) {
      const found = yield* retryRead(
        appRequest(context, {
          group: "blocks",
          operation: "blocks.get",
          blockId,
          send: (client) => client.get({ path: { blockId } }),
        }),
      );

      return yield* typedBlock(block, yield* requireBlockType(block, found));
    }),
    update: Effect.fn("ReintersectAppClient.blocks.update")(function* <T extends AnyBlockDef>(
      block: T,
      blockId: string,
      patch: BlockPatch<T>,
    ) {
      const payload = yield* statePayload(block, patch, "partial");
      const updated = yield* appRequest(context, {
        group: "blocks",
        operation: "blocks.update",
        blockId,
        send: (client) => client.update({ path: { blockId }, payload }),
      });

      return yield* typedBlock(block, updated);
    }),
    replace: Effect.fn("ReintersectAppClient.blocks.replace")(function* <T extends AnyBlockDef>(
      block: T,
      blockId: string,
      next: BlockReplacement<T>,
    ) {
      const payload = yield* statePayload(block, next, "full");
      const replaced = yield* appRequest(context, {
        group: "blocks",
        operation: "blocks.replace",
        blockId,
        send: (client) => client.replaceState({ path: { blockId }, payload }),
      });

      return yield* typedBlock(block, replaced);
    }),
    revalidate: Effect.fn("ReintersectAppClient.blocks.revalidate")((blockId: string) =>
      appRequest(context, {
        group: "blocks",
        operation: "blocks.revalidate",
        blockId,
        send: (client) => client.revalidate({ path: { blockId } }),
      }),
    ),
    query: Effect.fn("ReintersectAppClient.blocks.query")(function* <T extends AnyBlockDef>(
      block: T,
      input: BlockQueryInput<T>,
    ) {
      const stateMatch = yield* encodeStateMatch(block, input.stateMatch);
      const page = yield* retryRead(
        appRequest(context, {
          group: "blocks",
          operation: "blocks.query",
          send: (client) =>
            client.query({
              payload: {
                type: block.type,
                stateMatch,
                ...(input.cursor === undefined ? {} : { cursor: input.cursor }),
                ...(input.limit === undefined ? {} : { limit: input.limit }),
              },
            }),
        }),
      );
      const items = yield* Effect.forEach(page.items, (item) => typedBlock(block, item));

      return { items, nextCursor: page.nextCursor };
    }),
    updateWhere: Effect.fn("ReintersectAppClient.blocks.updateWhere")(function* <
      T extends AnyBlockDef,
    >(block: T, input: BlockUpdateWhereInput<T>) {
      const stateMatch = yield* encodeStateMatch(block, input.stateMatch);
      const state = yield* encodeBlockState(block, input.state, {
        encoding: "partial",
        field: "state",
      });

      return yield* appRequest(context, {
        group: "blocks",
        operation: "blocks.updateWhere",
        send: (client) => client.updateWhere({ payload: { type: block.type, stateMatch, state } }),
      });
    }),
  }) satisfies RuntimeBlockClient<"effect">;
