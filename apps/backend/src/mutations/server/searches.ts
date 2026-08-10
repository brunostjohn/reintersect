import { Cuid2Schema } from "@reintersect/effect/schema";
import { searchesClientMutators } from "@reintersect/zero/mutations";
import { Effect, Schema } from "effect";
import { clampCreatedAt } from "#mutations/server/createdAt";
import { defineServerEffectMutator } from "#zero/effect/server";

export const searchesServerMutators = {
  create: defineServerEffectMutator(
    Schema.Struct({
      query: Schema.String,
      id: Cuid2Schema,
      postId: Schema.optional(Schema.String),
      circleId: Schema.optional(Schema.String),
      memberId: Schema.optional(Schema.String),
      type: Schema.String,
      createdAt: Schema.Int,
    }),
    Effect.fn("searches.create.server")(function* ({
      args: { id, createdAt: rawCreatedAt, ...restSearchArgs },
      ctx,
    }) {
      const createdAt = yield* clampCreatedAt(rawCreatedAt);

      yield* searchesClientMutators.create.effect({
        args: { id, createdAt, ...restSearchArgs },
        ctx,
      });
    }),
  ),
};
