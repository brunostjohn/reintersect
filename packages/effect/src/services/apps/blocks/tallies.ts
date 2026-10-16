import type { IntegrationBlockTallyRow, IntegrationBlockTree } from "./types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Match, Option, Order, pipe, Record, Schema } from "effect";
import { decodeStoredTree, inputNodeOf, locateInTree } from "./tree";

const ViewerValueSchema = Schema.Union(Schema.Array(Schema.String), Schema.String, Schema.Boolean);

const VotersSchema = Schema.Array(Schema.String);

export interface TallyViewerValue {
  readonly memberId: string;
  readonly value: unknown;
  readonly updatedAt: number;
}

export interface ComputedTally {
  readonly value: string;
  readonly count: number;
  readonly voters: ReadonlyArray<string>;
}

const TRUE_VALUE = "true";

export const tallyValuesOf = (value: unknown): ReadonlyArray<string> =>
  Option.match(Schema.decodeUnknownOption(ViewerValueSchema)(value), {
    onNone: () => [],
    onSome: (decoded) =>
      Match.value(decoded).pipe(
        Match.when(Match.boolean, (flag) => (flag ? [TRUE_VALUE] : [])),
        Match.when(Match.string, (single) => [single]),
        Match.orElse((many) => Array.dedupe(many)),
      ),
  });

const byUpdatedAt = Order.mapInput(Order.number, ({ updatedAt }: TallyViewerValue) => updatedAt);

export const computeTallies = (
  values: ReadonlyArray<TallyViewerValue>,
  anonymous: boolean,
): ReadonlyArray<ComputedTally> =>
  pipe(
    Array.sort(values, byUpdatedAt),
    Array.flatMap(({ memberId, value }) =>
      Array.map(tallyValuesOf(value), (tallied) => ({ memberId, tallied })),
    ),
    Array.groupBy(({ tallied }) => tallied),
    Record.toEntries,
    Array.map(([value, entries]) => ({
      value,
      count: entries.length,
      voters: anonymous ? [] : Array.map(entries, ({ memberId }) => memberId),
    })),
  );

export interface StoredTally {
  readonly count: number;
  readonly voters: unknown;
}

export const recordedAnonymously = (rows: ReadonlyArray<StoredTally>) =>
  Array.some(
    rows,
    ({ count, voters }) =>
      count > 0 &&
      Option.exists(Schema.decodeUnknownOption(VotersSchema)(voters), Array.isEmptyReadonlyArray),
  );

export const talliesMapOf = (rows: ReadonlyArray<IntegrationBlockTallyRow>) =>
  Record.map(
    Array.groupBy(rows, ({ input }) => input),
    (entries) => Record.fromEntries(Array.map(entries, ({ value, count }) => [value, count])),
  );

export const loadBlockTallies = Effect.fn("integrationBlocks.loadTallies")(function* (
  blockId: string,
) {
  const db = yield* PrismaService;

  const rows = yield* db.integrationBlockTally.findMany({
    where: { blockId },
    select: { input: true, value: true, count: true },
  });

  return talliesMapOf(rows);
});

export interface TallyLocation {
  readonly restricted: boolean;
  readonly slotId: string | null;
}

export const tallyLocationOf = (
  chain: Option.Option<ReadonlyArray<{ readonly id: string }>>,
): TallyLocation =>
  Option.match(chain, {
    onNone: () => ({ restricted: true, slotId: null }),
    onSome: (slots) =>
      Option.match(Array.last(slots), {
        onNone: () => ({ restricted: false, slotId: null }),
        onSome: ({ id }) => ({ restricted: true, slotId: id }),
      }),
  });

export const treeHasInput = (input: string) => (tree: IntegrationBlockTree) =>
  Option.isSome(inputNodeOf(tree, input));

export const relinkBlockTallies = Effect.fn("integrationBlocks.relinkTallies")(function* (
  blockId: string,
  publicTree: IntegrationBlockTree,
) {
  const db = yield* PrismaService;

  const inputs = yield* db.integrationBlockTally.findMany({
    where: { blockId },
    distinct: ["input"],
    select: { input: true },
  });

  if (!Array.isNonEmptyReadonlyArray(inputs)) return;

  const rows = yield* db.integrationBlockAudienceSlot.findMany({
    where: { blockId },
    select: { id: true, slot: true, tree: true },
  });
  const slots = yield* Effect.forEach(rows, ({ tree, ...slot }) =>
    Effect.map(decodeStoredTree(tree), (decoded) => ({ ...slot, tree: decoded })),
  );

  yield* Effect.forEach(
    inputs,
    ({ input }) =>
      db.integrationBlockTally.updateMany({
        where: { blockId, input },
        data: tallyLocationOf(locateInTree(publicTree, slots, treeHasInput(input))),
      }),
    { discard: true },
  );
});
