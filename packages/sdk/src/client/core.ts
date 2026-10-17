import type { Effect } from "effect";
import type { AnyApp } from "#app/appTypes";
import type { AnyBlockDef, BlockPatch, BlockReplacement } from "#app/blockBase";
import type { AppClient, ClientFlavour, ReferenceKindsOf } from "./clientTypes";
import type { BlockInsertInput, BlockQueryInput, BlockUpdateWhereInput } from "./inputTypes";
import type { AppClientContext, RuntimeAppClient } from "./types";
import { runEffectResult } from "#result";
import { makeBlockOperations } from "./blocks";
import { makeOperations } from "./operations";

export type CallBoundary = <A, E>(effect: Effect.Effect<A, E>) => Effect.Effect<A, E>;

export const makeAppClient = (context: AppClientContext): RuntimeAppClient<"effect"> => ({
  blocks: makeBlockOperations(context),
  ...makeOperations(context),
});

export const toPromiseClient = (
  client: RuntimeAppClient<"effect">,
  boundary: CallBoundary,
): RuntimeAppClient<"promise"> => {
  const run = <A, E>(effect: Effect.Effect<A, E>) => runEffectResult({ effect: boundary(effect) });

  return {
    blocks: {
      insert: <T extends AnyBlockDef>(block: T, input: BlockInsertInput<T>) =>
        run(client.blocks.insert(block, input)),
      get: <T extends AnyBlockDef>(block: T, blockId: string) =>
        run(client.blocks.get(block, blockId)),
      update: <T extends AnyBlockDef>(block: T, blockId: string, patch: BlockPatch<T>) =>
        run(client.blocks.update(block, blockId, patch)),
      replace: <T extends AnyBlockDef>(block: T, blockId: string, next: BlockReplacement<T>) =>
        run(client.blocks.replace(block, blockId, next)),
      revalidate: (blockId) => run(client.blocks.revalidate(blockId)),
      query: <T extends AnyBlockDef>(block: T, input: BlockQueryInput<T>) =>
        run(client.blocks.query(block, input)),
      updateWhere: <T extends AnyBlockDef>(block: T, input: BlockUpdateWhereInput<T>) =>
        run(client.blocks.updateWhere(block, input)),
    },
    references: {
      push: (input) => run(client.references.push(input)),
      revalidate: (target) => run(client.references.revalidate(target)),
    },
    notifications: { send: (input) => run(client.notifications.send(input)) },
    replies: { create: (input) => run(client.replies.create(input)) },
    invocations: {
      respond: (input) => run(client.invocations.respond(input)),
      update: (input) => run(client.invocations.update(input)),
    },
    streams: { sendEvent: (input) => run(client.streams.sendEvent(input)) },
    searchObjects: {
      upsert: (input) => run(client.searchObjects.upsert(input)),
      remove: (target) => run(client.searchObjects.remove(target)),
    },
    memories: { create: (input) => run(client.memories.create(input)) },
  };
};

export const typedClient = <A extends AnyApp, F extends ClientFlavour>(
  client: RuntimeAppClient<F>,
) => client as unknown as AppClient<A["~scopes"], A["~blocks"], ReferenceKindsOf<A>, F>;
