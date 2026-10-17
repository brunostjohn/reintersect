import { decodeUlidTime, isUlid } from "@reintersect/database/ulid";
import { Array, Option } from "effect";

interface SendTimeOptions {
  readonly at: number;
  readonly after: ReadonlyArray<string | null | undefined>;
}

export const sendTimeAfter = ({ at, after }: SendTimeOptions) =>
  Array.reduce(
    Array.filterMap(after, (id) => Option.filter(Option.fromNullable(id), isUlid)),
    at,
    (latest, id) => Math.max(latest, decodeUlidTime(id) + 1),
  );
