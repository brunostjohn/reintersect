import { Effect, Predicate, Stream } from "effect";

export const isStream = (u: unknown): u is Stream.Stream<unknown, unknown, unknown> =>
  Predicate.hasProperty(u, Stream.StreamTypeId) || Effect.isEffect(u);
