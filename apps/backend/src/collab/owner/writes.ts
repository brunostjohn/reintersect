import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryWriteRequest, StoryWriteResult } from "@reintersect/story-doc";
import type { Node } from "@tiptap/pm/model";
import type { SettledWrite, WriteIndex, WriteTicket } from "#collab/owner/types";
import type { AbsorbSource, PreparedWrite } from "#collab/ownership/ownerRpc";
import { StoryBlockIdSchema } from "@reintersect/story-doc";
import { STORY_BLOCK_ID_ATTR, STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Deferred, Effect, Either, HashMap, HashSet, Option, pipe, Schema } from "effect";
import { StoryNotOwnerError } from "#collab/types";

export const STORY_WRITE_IDEMPOTENCY_CAPACITY = 512;

export const STORY_INIT_WRITE_PREFIX = "story-init:";

export const UNPREPARED_WRITE: PreparedWrite = { coveredGates: [], sources: [] };

interface PendingWriteOptions {
  readonly request: StoryWriteRequest;
  readonly prepared: PreparedWrite;
  readonly core: Node;
}

const UNABSORBED_TYPES = HashSet.make<ReadonlyArray<string>>(
  STORY_NODE.title,
  STORY_NODE.region,
  STORY_NODE.live,
  STORY_NODE.hiddenBlock,
  STORY_NODE.hiddenInline,
);

const ownBlockId = (node: Node) =>
  Option.toArray(Schema.decodeUnknownOption(StoryBlockIdSchema)(node.attrs[STORY_BLOCK_ID_ATTR]));

const blockIdsIn = (node: Node): ReadonlyArray<string> =>
  Array.flatMap(node.children, (child) => [...ownBlockId(child), ...blockIdsIn(child)]);

const absorbableBlockIds = (source: Node) =>
  pipe(
    source.children,
    Array.filter((block) => !HashSet.has(UNABSORBED_TYPES, block.type.name)),
    Array.flatMap((block) => [...ownBlockId(block), ...blockIdsIn(block)]),
  );

const absorbedNodeOf = (core: Node, { doc }: AbsorbSource) =>
  pipe(
    Either.try(() => core.type.schema.nodeFromJSON(doc)),
    Either.getRight,
    Option.map((node) => {
      const present = HashSet.fromIterable(blockIdsIn(core));

      return Array.some(absorbableBlockIds(node), (blockId) => HashSet.has(present, blockId))
        ? core.type.create()
        : node;
    }),
  );

export const pendingWriteOf = ({ request, prepared, core }: PendingWriteOptions) => {
  const { passGate } = request.origin;
  const covered = HashSet.fromIterable(prepared.coveredGates);
  const sources = HashMap.fromIterable(
    Array.filterMap(prepared.sources, (source) =>
      Option.map(absorbedNodeOf(core, source), (node) => [source.storyId, node] as const),
    ),
  );

  return {
    request,
    passGateCovers: (gate: StoryGate | null) =>
      passGate === null || (gate !== null && (gate === passGate || HashSet.has(covered, gate))),
    absorbSource: (fromStoryId: string) => HashMap.get(sources, fromStoryId),
  };
};

export const emptyWriteIndex = () => ({
  tickets: HashMap.empty<string, WriteTicket>(),
  order: Array.empty<string>(),
});

interface RememberWriteOptions {
  readonly index: WriteIndex;
  readonly writeId: string;
  readonly ticket: WriteTicket;
  readonly queued: HashSet.HashSet<string>;
}

export const rememberWrite = ({ index, writeId, ticket, queued }: RememberWriteOptions) => {
  const order = Array.append(index.order, writeId);
  const evicted = HashSet.fromIterable(
    Array.take(
      Array.filter(order, (id) => id !== writeId && !HashSet.has(queued, id)),
      order.length - STORY_WRITE_IDEMPOTENCY_CAPACITY,
    ),
  );

  return {
    tickets: HashMap.removeMany(HashMap.set(index.tickets, writeId, ticket), evicted),
    order: Array.filter(order, (id) => !HashSet.has(evicted, id)),
  };
};

export const forgetWrites = (index: WriteIndex, writeIds: ReadonlyArray<string>) => {
  const forgotten = HashSet.fromIterable(writeIds);

  return {
    tickets: HashMap.removeMany(index.tickets, forgotten),
    order: Array.filter(index.order, (id) => !HashSet.has(forgotten, id)),
  };
};

export const makeWriteTicket = Effect.all({
  applied: Deferred.make<StoryWriteResult, StoryNotOwnerError>(),
  persisted: Deferred.make<StoryWriteResult, StoryNotOwnerError>(),
});

export const awaitWrite = (ticket: WriteTicket, durability: StoryWriteRequest["durability"]) =>
  Deferred.await(durability === "applied" ? ticket.applied : ticket.persisted);

interface SettleWritesOptions {
  readonly settled: ReadonlyArray<SettledWrite>;
  readonly coreSeq: number;
}

export const settleApplied = ({ settled, coreSeq }: SettleWritesOptions) =>
  Effect.forEach(
    settled,
    ({ ticket, results }) => Deferred.succeed(ticket.applied, { coreSeq, results }),
    { discard: true },
  );

export const settlePersisted = ({ settled, coreSeq }: SettleWritesOptions) =>
  Effect.forEach(
    settled,
    ({ ticket, results }) => Deferred.succeed(ticket.persisted, { coreSeq, results }),
    { discard: true },
  );

export const abandonWrites = (storyId: string, tickets: Iterable<WriteTicket>) => {
  const error = new StoryNotOwnerError({ storyId });

  return Effect.forEach(
    tickets,
    (ticket) =>
      Deferred.fail(ticket.applied, error).pipe(
        Effect.zipRight(Deferred.fail(ticket.persisted, error)),
      ),
    { discard: true },
  );
};
