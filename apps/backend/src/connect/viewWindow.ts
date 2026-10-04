import { Array, Data, Match, Option, pipe } from "effect";

export type ViewWindowDirection = "forward" | "backward";

export type ViewWindowRequest = Data.TaggedEnum<{
  Head: Record<never, never>;
  From: { readonly cursor: string; readonly direction: ViewWindowDirection };
  Around: { readonly id: string };
}>;

export const ViewWindowRequest = Data.taggedEnum<ViewWindowRequest>();

export interface ViewWindowParams {
  readonly cursor?: string | undefined;
  readonly direction?: ViewWindowDirection | undefined;
  readonly around?: string | undefined;
}

export const viewWindowRequest = ({ cursor, direction, around }: ViewWindowParams) =>
  pipe(
    Option.fromNullable(around),
    Option.map((id) => ViewWindowRequest.Around({ id })),
    Option.orElse(() =>
      Option.map(
        Option.all({
          cursor: Option.fromNullable(cursor),
          direction: Option.fromNullable(direction),
        }),
        ViewWindowRequest.From,
      ),
    ),
    Option.getOrElse(() => ViewWindowRequest.Head()),
  );

export const windowAnchorId = (request: ViewWindowRequest) =>
  pipe(
    Option.liftPredicate(request, ViewWindowRequest.$is("Around")),
    Option.map(({ id }) => id),
    Option.getOrNull,
  );

export interface ViewWindow<Row> {
  readonly items: ReadonlyArray<Row>;
  readonly hasPrevious: boolean;
  readonly hasNext: boolean;
}

export interface HeadWindowOptions<Row> {
  readonly rows: ReadonlyArray<Row>;
  readonly limit: number;
}

export const headWindow = <Row>({ rows, limit }: HeadWindowOptions<Row>) => ({
  items: Array.take(rows, limit),
  hasPrevious: false,
  hasNext: rows.length > limit,
});

export interface DirectionalWindowOptions<Row> extends HeadWindowOptions<Row> {
  readonly direction: ViewWindowDirection;
}

export const directionalWindow = <Row>({
  rows,
  limit,
  direction,
}: DirectionalWindowOptions<Row>) => {
  const page = Array.take(rows, limit);
  const more = rows.length > limit;
  const reached = Array.isNonEmptyReadonlyArray(page);

  return Match.value(direction).pipe(
    Match.when("forward", () => ({ items: page, hasPrevious: reached, hasNext: more })),
    Match.when("backward", () => ({
      items: Array.reverse(page),
      hasPrevious: more,
      hasNext: reached,
    })),
    Match.exhaustive,
  );
};

export interface AroundWindowOptions<Row> {
  readonly anchor: Row;
  readonly previous: ReadonlyArray<Row>;
  readonly next: ReadonlyArray<Row>;
  readonly limit: number;
}

export const aroundWindow = <Row>({ anchor, previous, next, limit }: AroundWindowOptions<Row>) => {
  const slots = limit - 1;
  const previousTake = Math.min(
    previous.length,
    Math.max(Math.floor(slots / 2), slots - next.length),
  );
  const nextTake = Math.min(next.length, slots - previousTake);

  return {
    items: [
      ...Array.reverse(Array.take(previous, previousTake)),
      anchor,
      ...Array.take(next, nextTake),
    ],
    hasPrevious: previous.length > previousTake,
    hasNext: next.length > nextTake,
  };
};

export const windowCursors = <Row>(slice: ViewWindow<Row>, encode: (row: Row) => string) => ({
  previousCursor: pipe(
    Array.head(slice.items),
    Option.filter(() => slice.hasPrevious),
    Option.map(encode),
    Option.getOrNull,
  ),
  nextCursor: pipe(
    Array.last(slice.items),
    Option.filter(() => slice.hasNext),
    Option.map(encode),
    Option.getOrNull,
  ),
});
