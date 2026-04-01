import { WaitTokens } from "@reintersect/effect/services";
import { Effect, Option } from "effect";

export const awaitMutation = Effect.fn("awaitMutation")(function* (
  mutationId: Option.Option<string>,
) {
  const waitTokens = yield* WaitTokens;

  if (Option.isSome(mutationId)) {
    const mutationToken = yield* waitTokens.get(`mutation-${mutationId.value}`);
    yield* mutationToken.wait;
  }
});
