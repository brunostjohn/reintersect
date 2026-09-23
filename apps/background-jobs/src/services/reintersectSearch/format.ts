import type {
  ReintersectSearchCircle,
  ReintersectSearchCircleContext,
} from "#services/reintersectSearch/types";
import { Array, HashMap, Option, pipe, Tuple } from "effect";

export const byId = <Value extends { readonly id: string }>(values: ReadonlyArray<Value>) =>
  HashMap.fromIterable(
    pipe(
      values,
      Array.map((value) => Tuple.make(value.id, value)),
    ),
  );

export const circleContext = (circle: ReintersectSearchCircle): ReintersectSearchCircleContext => ({
  emoji: circle.emoji,
  id: circle.id,
  name: circle.name,
  slug: circle.slug,
});

export const excerpt = (...values: ReadonlyArray<string | null | undefined>) =>
  pipe(
    values,
    Array.findFirst((value): value is string => Boolean(value?.trim())),
    Option.map((value) => value.trim().slice(0, 600)),
    Option.getOrElse(() => ""),
  );
