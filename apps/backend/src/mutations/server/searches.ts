import { assertCuid } from "@reintersect/effect/utils";
import { Effect, Schema } from "effect";
import { searchesClientMutators } from "@/mutations/client/searches";
import { defineServerEffectMutator } from "@/zero/effect/server";

export const searchesServerMutators = {
  create: defineServerEffectMutator(
    Schema.Struct({
      query: Schema.String,
      id: Schema.String,
      postId: Schema.optional(Schema.String),
      circleId: Schema.optional(Schema.String),
      memberId: Schema.optional(Schema.String),
      type: Schema.String,
    }),
    Effect.fn("searches.create.server")(function* ({ args: { id, ...restSearchArgs }, ctx }) {
      yield* assertCuid(id);

      yield* searchesClientMutators.create.effect({ args: { id, ...restSearchArgs }, ctx });
    }),
  ),
};
