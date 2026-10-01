import { currentTraceContext, traceContextLinks } from "@reintersect/effect/utils";
import { Effect, Option } from "effect";

export const withCallEventSpan =
  (name: string) =>
  <A, E, R>(self: Effect.Effect<A, E, R>) =>
    Effect.gen(function* () {
      const parent = yield* currentTraceContext;

      return yield* self.pipe(
        Effect.withSpan(name, {
          root: true,
          links: traceContextLinks(Option.getOrUndefined(parent)),
        }),
      );
    });
