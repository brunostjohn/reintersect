import { HttpApiBuilder } from "@effect/platform";
import { ReintersectAppApi } from "@reintersect/api/apps";
import { Effect } from "effect";
import { checkTreeIssues, consumeCheckBudget } from "./checkTrees";

export const ReintersectAppCheckApiLive = HttpApiBuilder.group(
  ReintersectAppApi,
  "check",
  (handlers) =>
    handlers.handle(
      "trees",
      Effect.fn("reintersectAppApi.check.trees")(function* ({ payload }) {
        yield* consumeCheckBudget;

        const results = yield* Effect.forEach(payload.trees, ({ key, tree }) =>
          Effect.map(checkTreeIssues(tree), (issues) => ({ key, issues })),
        );

        return { results };
      }),
    ),
);
