import type { Array as EffectArrayTypes, HashSet } from "effect";
import type { MemoryKind, MemorySalience } from "#schema/index";
import { Array as EffectArray, Option, Order, pipe, Record } from "effect";
import { memoryTokens, tokenJaccard } from "./similarity";

export interface MemoryDuplicateRow {
  readonly id: string;
  readonly kind: MemoryKind;
  readonly text: string;
  readonly salience: MemorySalience;
  readonly createdAt: Date;
}

export interface MemoryDuplicateGroup<Row extends MemoryDuplicateRow = MemoryDuplicateRow> {
  readonly memories: EffectArrayTypes.NonEmptyReadonlyArray<Row>;
}

export interface DuplicateGroupsOptions<Row extends MemoryDuplicateRow> {
  readonly maxGroups: number;
  readonly rows: ReadonlyArray<Row>;
  readonly threshold: number;
}

interface TokenisedRow<Row extends MemoryDuplicateRow> {
  readonly row: Row;
  readonly tokens: HashSet.HashSet<string>;
}

const rootOf = (parents: Map<string, string>, id: string): string => {
  const parent = parents.get(id);

  return parent === undefined || parent === id ? id : rootOf(parents, parent);
};

const unite = (parents: Map<string, string>, left: string, right: string) => {
  const leftRoot = rootOf(parents, left);
  const rightRoot = rootOf(parents, right);

  if (leftRoot !== rightRoot) parents.set(rightRoot, leftRoot);
};

const linkSimilarRows = <Row extends MemoryDuplicateRow>(
  parents: Map<string, string>,
  tokenised: ReadonlyArray<TokenisedRow<Row>>,
  threshold: number,
) => {
  tokenised.forEach((left, leftIndex) => {
    tokenised.forEach((right, rightIndex) => {
      if (rightIndex <= leftIndex) return;
      if (tokenJaccard(left.tokens, right.tokens) >= threshold)
        unite(parents, left.row.id, right.row.id);
    });
  });
};

const newestMillis = ({ memories }: MemoryDuplicateGroup<MemoryDuplicateRow>) =>
  pipe(
    memories,
    EffectArray.map(({ createdAt }) => createdAt.getTime()),
    EffectArray.reduce(0, (newest, millis) => Math.max(newest, millis)),
  );

const byNewestFirst = Order.mapInput(
  Order.reverse(Order.number),
  ({ createdAt }: MemoryDuplicateRow) => createdAt.getTime(),
);

const byGroupWeight = Order.combine(
  Order.mapInput(
    Order.reverse(Order.number),
    ({ memories }: MemoryDuplicateGroup<MemoryDuplicateRow>) => memories.length,
  ),
  Order.mapInput(Order.reverse(Order.number), newestMillis),
);

export const duplicateGroups = <Row extends MemoryDuplicateRow>({
  maxGroups,
  rows,
  threshold,
}: DuplicateGroupsOptions<Row>) => {
  if (maxGroups <= 0) return EffectArray.empty<MemoryDuplicateGroup<Row>>();

  const parents = new Map<string, string>();

  Record.toEntries(EffectArray.groupBy(rows, ({ kind }) => kind)).forEach(([, kindRows]) => {
    linkSimilarRows(
      parents,
      kindRows.map((row): TokenisedRow<Row> => ({ row, tokens: memoryTokens(row.text) })),
      threshold,
    );
  });

  return pipe(
    EffectArray.groupBy(rows, ({ id }) => rootOf(parents, id)),
    Record.toEntries,
    EffectArray.filterMap(([, memories]) =>
      memories.length < 2
        ? Option.none<MemoryDuplicateGroup<Row>>()
        : Option.some<MemoryDuplicateGroup<Row>>({
            memories: EffectArray.sort(memories, byNewestFirst),
          }),
    ),
    EffectArray.sort(byGroupWeight),
    EffectArray.take(maxGroups),
  );
};
