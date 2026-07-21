import { Array, Option, pipe } from "effect";

export const REINTERSECT_API_DEFAULT_PAGE_SIZE = 50;

export const prismaCursor = (cursor?: string) =>
  pipe(
    Option.fromNullable(cursor),
    Option.match({
      onNone: () => ({}),
      onSome: (id) => ({ cursor: { id }, skip: 1 }) as const,
    }),
  );

export const pageRows = <Row>(rows: ReadonlyArray<Row>, limit: number) =>
  pipe(rows, Array.take(limit));

export const nextPageCursor = <Row extends { readonly id: string }>(
  rows: ReadonlyArray<Row>,
  limit: number,
) =>
  pipe(
    rows,
    Option.liftPredicate((values) => values.length > limit),
    Option.flatMap((values) => pipe(values, Array.take(limit), Array.last)),
    Option.map(({ id }) => id),
    Option.getOrNull,
  );
