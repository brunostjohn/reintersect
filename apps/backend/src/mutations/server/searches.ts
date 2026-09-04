import { Cuid2Schema } from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { searchesClientMutators } from "@reintersect/zero/mutations";
import { Effect, Match, Schema } from "effect";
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
      const analytics = yield* AnalyticsService;

      const createdAt = yield* clampCreatedAt(rawCreatedAt);

      yield* searchesClientMutators.create.effect({
        args: { id, createdAt, ...restSearchArgs },
        ctx,
      });

      const { circleId, memberId, postId, query, type } = restSearchArgs;

      const selectedTarget = Match.value(type).pipe(
        Match.when("post", () => ({ target_post_id: postId })),
        Match.when("circle", () => ({ target_circle_id: circleId })),
        Match.when("member", () => ({ target_member_id: memberId })),
        Match.orElse(() => ({})),
      );

      yield* defer(
        analytics.sessionFromCtx(ctx).capture("search_result_opened", {
          query_length: query.length,
          result_type: type,
          ...selectedTarget,
        }),
      );
    }),
  ),
};
