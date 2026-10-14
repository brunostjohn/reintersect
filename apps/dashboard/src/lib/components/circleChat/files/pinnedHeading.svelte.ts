import type { FilesGroup } from "./filesGroups";
import type { GroupedRow } from "./filesRows";
import { Array, Option, pipe } from "effect";
import { SECTION_GAP_PX } from "./filesRows";

interface PinnedSpan {
  readonly start: number;
}

interface PinnedList<Row> {
  readonly viewport: { readonly offset: number } | null;
  readonly viewportRows: { readonly first: Row } | null;
  spanOf(key: string): PinnedSpan | undefined;
}

interface PinnedHeadingOptions<Row> {
  readonly list: () => PinnedList<Row> | undefined;
  readonly rows: () => ReadonlyArray<GroupedRow<unknown>>;
  readonly keyOf: (row: Row) => string;
  readonly height: () => number;
}

export interface PinnedHeading {
  readonly group: FilesGroup;
  readonly push: number;
}

export const usePinnedHeading = <Row>(options: PinnedHeadingOptions<Row>) => {
  const run = $derived.by(() => {
    const rows = options.rows();
    const keys = Array.map(rows, ({ group }) => group.key);
    const indexes = Array.map(rows, (_, index) => index);

    return {
      rows,
      indexByKey: new Map(Array.map(rows, ({ key }, index): [string, number] => [key, index])),
      heads: Array.drop(
        Array.scan(indexes, 0, (head, index) =>
          index > 0 && keys[index - 1] === keys[index] ? head : index,
        ),
        1,
      ),
      nextHeads: Array.dropRight(
        Array.scanRight(indexes, rows.length, (next, index) =>
          keys[index + 1] === keys[index] ? next : index + 1,
        ),
        1,
      ),
    };
  });

  const startOf = (list: PinnedList<Row>, index: number | undefined) =>
    pipe(
      Option.fromNullable(index),
      Option.flatMap((at) => Array.get(run.rows, at)),
      Option.flatMap(({ key }) => Option.fromNullable(list.spanOf(key))),
      Option.map(({ start }) => start),
    );

  const pinned = $derived.by((): PinnedHeading | null => {
    const list = options.list();
    const offset = list?.viewport?.offset;
    const first = list?.viewportRows?.first;

    if (list === undefined || offset === undefined || first === undefined) return null;

    const index = run.indexByKey.get(options.keyOf(first));
    const head = index === undefined ? undefined : run.heads[index];
    const group = index === undefined ? undefined : run.rows[index]?.group;
    const headingTop = Option.map(
      startOf(list, head),
      (start) => start + (head === 0 ? 0 : SECTION_GAP_PX),
    );

    if (group === undefined || Option.getOrElse(headingTop, () => offset) >= offset) return null;

    return {
      group,
      push: Option.match(startOf(list, index === undefined ? undefined : run.nextHeads[index]), {
        onNone: () => 0,
        onSome: (start) => Math.min(0, start - offset - options.height()),
      }),
    };
  });

  return {
    get current() {
      return pinned;
    },
  };
};
