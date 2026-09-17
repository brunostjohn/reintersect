import { Array, Effect, Option, pipe } from "effect";

export interface KeysetScanOptions<A, E, R> {
  readonly cursorOf: (row: A) => string;
  readonly loadPage: (after: string | null) => Effect.Effect<ReadonlyArray<A>, E, R>;
  readonly pageSize: number;
}

export const scanKeyset = <A, E, R>({ cursorOf, loadPage, pageSize }: KeysetScanOptions<A, E, R>) =>
  Effect.iterate(
    { done: false, pages: 0, rows: Array.empty<A>() as ReadonlyArray<A> },
    {
      while: ({ done }) => !done,
      body: (scan) =>
        loadPage(pipe(Array.last(scan.rows), Option.map(cursorOf), Option.getOrNull)).pipe(
          Effect.map((page) => ({
            done: page.length < pageSize,
            pages: scan.pages + 1,
            rows: Array.appendAll(scan.rows, page),
          })),
        ),
    },
  );
