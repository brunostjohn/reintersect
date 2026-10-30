import type { BackfillRunOptions } from "#evals/structuring/backfill/types";
import { Effect, Match } from "effect";
import { openRouterAssignModel, subscriptionAssignModel } from "#evals/structuring/backfill/route";
import { runBackfill } from "#evals/structuring/backfill/run";
import { EvalSubscriptionLive } from "#evals/subscriptionLayer";

export const isModelBackfill = ({ dryRun, route, allowPaid }: BackfillRunOptions) =>
  !dryRun && (route._tag === "Subscription" || allowPaid);

export const backfillWithModel = (options: BackfillRunOptions) =>
  Match.value(options.route).pipe(
    Match.tagsExhaustive({
      Subscription: (route) =>
        Effect.flatMap(subscriptionAssignModel(route), (model) =>
          runBackfill({ options, model }),
        ).pipe(Effect.provide(EvalSubscriptionLive)),
      OpenRouter: () =>
        Effect.flatMap(openRouterAssignModel, (model) => runBackfill({ options, model })),
    }),
  );
