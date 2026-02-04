import { searchesClientMutators } from "@/mutations/client";
import { defineServerEffectMutator } from "@/zero/effect/server";
import { type } from "arktype";
import { Effect } from "effect";
import { assertCuid } from "@/effectUtils";

export const searchesServerMutators = {
  create: defineServerEffectMutator(
    type({
      query: "string",
      id: "string",
      postId: "string?",
      circleId: "string?",
      memberId: "string?",
      type: "string",
    }),
    Effect.fn("searches.create.server")(function* ({ args: { id, ...restSearchArgs }, ctx }) {
      yield* assertCuid(id);

      yield* searchesClientMutators.create.effect({ args: { id, ...restSearchArgs }, ctx });
    }),
  ),
};
