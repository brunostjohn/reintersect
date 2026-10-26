import type { ActivityOpenRequest } from "@reintersect/effect/schema";
import { Array, Effect, Option } from "effect";
import { settleActivityRequests } from "./settleRows";

interface RequestSettlement {
  readonly prefix: string;
  readonly settles: (id: string) => (request: ActivityOpenRequest) => boolean;
}

const REQUEST_SETTLEMENTS: ReadonlyArray<RequestSettlement> = [
  {
    prefix: "call::",
    settles:
      (id) =>
      ({ identity }) =>
        identity === `call:${id}:join`,
  },
  {
    prefix: "callMirror::",
    settles:
      (id) =>
      ({ identity }) =>
        identity === `mirror:${id}:join`,
  },
];

const settlementOf = (deleteKey: string) =>
  Option.map(
    Array.findFirst(REQUEST_SETTLEMENTS, ({ prefix }) => deleteKey.startsWith(prefix)),
    ({ prefix, settles }) =>
      settleActivityRequests({
        deleteKeys: [deleteKey],
        settles: settles(deleteKey.slice(prefix.length)),
      }),
  );

export const settleActivityForDeleteKeys = Effect.fn("activity.settleForDeleteKeys")(function* (
  deleteKeys: ReadonlyArray<string>,
) {
  yield* Effect.forEach(
    deleteKeys,
    (deleteKey) => Option.getOrElse(settlementOf(deleteKey), () => Effect.void),
    { discard: true },
  );
});
