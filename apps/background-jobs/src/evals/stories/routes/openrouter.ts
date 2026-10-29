import type { StoryEvalRouting, StoryRouteNeeds } from "#evals/stories/routes/types";
import { Array, Effect, HashMap, Option } from "effect";
import { STORY_JUDGE_MODEL, STORY_JUDGE_REASONING } from "#evals/stories/models";
import { loadOpenRouterTaskRoute, openRouterStoryRoute } from "#stories/model/routes";

export const openRouterRouting = Effect.fn("evals.stories.routes.openRouter")(function* ({
  tasks,
  judge,
  candidate,
}: StoryRouteNeeds) {
  const routes = yield* Effect.forEach(tasks, (task) =>
    Effect.map(loadOpenRouterTaskRoute(task), (route) => {
      const staged = Option.filter(candidate, ({ tasks: swapped }) =>
        Array.contains(swapped, task),
      );

      return [
        task,
        Option.match(staged, {
          onNone: () => route,
          onSome: ({ model }) => ({
            ...route,
            primary: openRouterStoryRoute(model, route.primary.reasoning),
          }),
        }),
      ] as const;
    }),
  );

  return {
    tasks: HashMap.fromIterable(routes),
    judge: Option.liftPredicate(
      openRouterStoryRoute(STORY_JUDGE_MODEL, STORY_JUDGE_REASONING),
      () => judge,
    ),
    notes: [],
  } satisfies StoryEvalRouting;
});
