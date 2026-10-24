import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import {
  proactiveReadClientMutators,
  SetProactiveReadArgsSchema,
} from "@reintersect/zero/mutations";
import { Effect } from "effect";
import { defineServerEffectMutator } from "#zero/effect/server";

export const proactiveReadServerMutators = {
  set: defineServerEffectMutator(
    SetProactiveReadArgsSchema,
    Effect.fn("proactiveRead.set.server")(function* ({ args: { source, key, enabled }, ctx }) {
      const analytics = yield* AnalyticsService;

      const { changed } = yield* proactiveReadClientMutators.set.effect({
        args: { source, key, enabled },
        ctx,
      });

      yield* analytics
        .sessionFromCtx(ctx)
        .capture("circle_agent_proactive_read_toggled", {
          source,
          toolkit_slug: source === "composio" ? key : undefined,
          enabled,
        })
        .pipe(
          defer,
          Effect.when(() => changed),
        );
    }),
  ),
};
