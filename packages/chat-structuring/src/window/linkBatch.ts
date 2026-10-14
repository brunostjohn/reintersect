import { Array, Duration, Option, pipe } from "effect";

export const LINK_BATCH_MAX_COUNT = 8;

export const LINK_BATCH_QUIET = Duration.millis(600);

export const LINK_BATCH_MAX_WAIT = Duration.seconds(2);

export interface LinkBatchArrival {
  readonly atMs: number;
}

export const linkBatchFlushAt = <A extends LinkBatchArrival>(pending: ReadonlyArray<A>) =>
  pipe(
    Array.head(pending),
    Option.map((first) => {
      const waited = Math.min(
        first.atMs + Duration.toMillis(LINK_BATCH_MAX_WAIT),
        Array.reduce(pending, first.atMs, (latest, { atMs }) => Math.max(latest, atMs)) +
          Duration.toMillis(LINK_BATCH_QUIET),
      );

      return Option.match(Array.get(pending, LINK_BATCH_MAX_COUNT - 1), {
        onNone: () => waited,
        onSome: (filling) => Math.min(waited, Math.max(first.atMs, filling.atMs)),
      });
    }),
  );

export const takeLinkBatch = <A extends LinkBatchArrival>(pending: ReadonlyArray<A>) =>
  Array.splitAt(pending, LINK_BATCH_MAX_COUNT);
