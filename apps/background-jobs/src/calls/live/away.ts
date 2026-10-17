import type { AwayTracker } from "./types";
import { CALL_AWAY_UNTIL_ATTRIBUTE } from "@reintersect/effect/schema/callLive";
import { Array, Effect, HashMap, Option, pipe, Ref } from "effect";

export const awayUntil = (attributes: Readonly<Record<string, string>>) =>
  pipe(
    Option.fromNullable(attributes[CALL_AWAY_UNTIL_ATTRIBUTE]),
    Option.map(Number),
    Option.filter((untilMs) => Number.isFinite(untilMs) && untilMs > 0),
  );

export const makeAwayTracker = Effect.gen(function* () {
  const away = yield* Ref.make(HashMap.empty<string, number>());

  const tracker: AwayTracker = {
    update: (identity, attributes) =>
      Ref.update(away, (current) =>
        Option.match(awayUntil(attributes), {
          onNone: () => HashMap.remove(current, identity),
          onSome: (untilMs) => HashMap.set(current, identity, untilMs),
        }),
      ),
    leave: (identity) => Ref.update(away, HashMap.remove(identity)),
    snapshot: Ref.get(away).pipe(
      Effect.map((current) =>
        Array.map(Array.fromIterable(current), ([identity, untilMs]) => ({ identity, untilMs })),
      ),
    ),
  };

  return tracker;
});
