import type { AnyBlockDef } from "#app/blockBase";
import type { Session, StoredBlock } from "./state";
import { ReintersectAppBlockNotFoundError } from "@reintersect/api/apps";
import { Array, Clock, Data, Effect, HashMap, Option, Order, pipe, Record, Ref } from "effect";
import { asRecord, blockRecord } from "./blockRecords";
import { decodeState, mergeState } from "./codec";
import { recordPush } from "./state";

const TEST_QUERY_PAGE_SIZE = 50;

interface QueryInput {
  readonly stateMatch: unknown;
  readonly cursor?: string;
  readonly limit?: number;
}

interface UpdateWhereInput {
  readonly stateMatch: unknown;
  readonly state: unknown;
}

const byId = Order.mapInput(Order.string, (stored: StoredBlock) => stored.id);

const notFound = (blockId: string) =>
  new ReintersectAppBlockNotFoundError({
    message: `Block ${blockId} was not found.`,
    path: Data.tuple(),
    blockId,
  });

const stateMatches = (stored: StoredBlock, stateMatch: unknown) =>
  Effect.map(decodeState(stored.def, stored.state), (state) =>
    Record.every(asRecord(stateMatch), (value, key) => asRecord(state)[key] === value),
  );

const matching = (session: Session, block: AnyBlockDef, stateMatch: unknown) =>
  Effect.flatMap(Ref.get(session.state.blocks), (blocks) =>
    Effect.filter(
      pipe(
        Array.fromIterable(HashMap.values(blocks)),
        Array.filter((stored) => stored.def.type === block.type),
        Array.sort(byId),
      ),
      (stored) => stateMatches(stored, stateMatch),
    ),
  );

export const getBlock = (session: Session) => (block: AnyBlockDef, blockId: string) =>
  Effect.gen(function* () {
    const now = yield* Clock.currentTimeMillis;
    const blocks = yield* Ref.get(session.state.blocks);

    return yield* Option.match(
      Option.filter(HashMap.get(blocks, blockId), (stored) => stored.def.type === block.type),
      {
        onNone: () => Effect.fail(notFound(blockId)),
        onSome: (stored) => blockRecord(stored, now),
      },
    );
  });

export const queryBlocks = (session: Session) => (block: AnyBlockDef, input: QueryInput) =>
  Effect.gen(function* () {
    const now = yield* Clock.currentTimeMillis;
    const found = yield* matching(session, block, input.stateMatch);

    const after = Array.filter(found, ({ id }) => input.cursor === undefined || id > input.cursor);
    const limit = input.limit ?? TEST_QUERY_PAGE_SIZE;
    const page = Array.take(after, limit);
    const items = yield* Effect.forEach(page, (stored) => blockRecord(stored, now));

    return {
      items,
      nextCursor:
        after.length > limit
          ? Option.getOrNull(Option.map(Array.last(page), ({ id }) => id))
          : null,
    };
  });

export const updateBlocksWhere =
  (session: Session) => (block: AnyBlockDef, input: UpdateWhereInput) =>
    Effect.gen(function* () {
      const found = yield* matching(session, block, input.stateMatch);
      const changed = yield* Effect.forEach(found, (stored) =>
        Effect.map(mergeState(stored.def, stored.state, input.state), (state) => ({
          ...stored,
          state,
          revision: stored.revision + 1,
          stale: true,
        })),
      );

      yield* recordPush(session.state, {
        operation: "blocks.updateWhere",
        type: block.type,
        stateMatch: asRecord(input.stateMatch),
        state: asRecord(input.state),
        updatedCount: changed.length,
      });
      yield* Ref.update(session.state.blocks, (blocks) =>
        Array.reduce(changed, blocks, (all, next) => HashMap.set(all, next.id, next)),
      );
      return { updatedCount: changed.length };
    });
