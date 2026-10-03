import { Option, pipe } from "effect";

interface StampedEntry<T> {
  readonly stamp: number;
  readonly value: T;
}

export interface StampedReadOptions<T> {
  readonly key: string;
  readonly stamp: number;
  readonly compute: () => T;
}

export class StampedMemo<T> {
  readonly #entries = new Map<string, StampedEntry<T>>();

  read = ({ key, stamp, compute }: StampedReadOptions<T>) =>
    pipe(
      Option.fromNullable(this.#entries.get(key)),
      Option.filter((entry) => entry.stamp === stamp),
      Option.match({
        onSome: ({ value }) => value,
        onNone: () => {
          const value = compute();

          this.#entries.set(key, { stamp, value });
          return value;
        },
      }),
    );
}
