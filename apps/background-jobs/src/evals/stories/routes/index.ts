import type { StoryEvalRouting, StoryRouteNeeds } from "#evals/stories/routes/types";
import type { StoryModelRoute } from "#stories/model/routes";
import { Array, Console, Effect, HashMap, Option } from "effect";
import { openRouterRouting } from "#evals/stories/routes/openrouter";
import { subscriptionRouting } from "#evals/stories/routes/subscription";
import { StoryEvalRoutes, StoryRouteChoice } from "#evals/stories/routes/types";
import {
  STORY_TASKS,
  StoryModelRouter,
  storyRouteModel,
  storyRouteProvider,
  storyRouteReasoning,
} from "#stories/model/routes";

const routeLine = (label: string, route: StoryModelRoute) =>
  `  ${label}: ${storyRouteProvider(route)} ${storyRouteModel(route)} (${storyRouteReasoning(route)})`;

const routingHeader = (choice: StoryRouteChoice) =>
  StoryRouteChoice.$match(choice, {
    Subscription: ({ provider }) =>
      `stories routes: the local subscriptions (${Option.match(provider, {
        onNone: () => "first working login",
        onSome: (first) => `${first} first`,
      })}); model calls cost nothing, embeddings stay on OpenRouter`,
    OpenRouter: ({ capUsd }) => `stories routes: OpenRouter, paid, capped at $${capUsd.toFixed(2)}`,
  });

export interface RenderStoryEvalRoutingOptions {
  readonly choice: StoryRouteChoice;
  readonly routing: StoryEvalRouting;
}

export const renderStoryEvalRouting = ({ choice, routing }: RenderStoryEvalRoutingOptions) =>
  Array.join(
    [
      routingHeader(choice),
      ...Array.filterMap(STORY_TASKS, (task) =>
        Option.map(HashMap.get(routing.tasks, task), ({ primary }) => routeLine(task, primary)),
      ),
      ...Option.toArray(Option.map(routing.judge, (judge) => routeLine("judge", judge))),
      ...Array.map(routing.notes, (note) => `  note: ${note}`),
    ],
    "\n",
  );

export interface WithStoryEvalRoutesOptions {
  readonly choice: StoryRouteChoice;
  readonly needs: StoryRouteNeeds;
}

export const withStoryEvalRoutes =
  ({ choice, needs }: WithStoryEvalRoutesOptions) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.gen(function* () {
      const routing: StoryEvalRouting = yield* StoryRouteChoice.$match(choice, {
        Subscription: ({ provider }) => subscriptionRouting({ provider, needs }),
        OpenRouter: () => openRouterRouting(needs),
      });

      yield* Console.log(renderStoryEvalRouting({ choice, routing }));

      return yield* effect.pipe(
        Effect.provideService(StoryEvalRoutes, routing),
        Effect.provideService(StoryModelRouter, {
          route: (task) =>
            Option.match(HashMap.get(routing.tasks, task), {
              onNone: () => Effect.dieMessage(`This stories command resolved no ${task} route`),
              onSome: Effect.succeed,
            }),
        }),
      );
    });

export const storyJudgeRoute = Effect.flatMap(StoryEvalRoutes, ({ judge }) =>
  Option.match(judge, {
    onNone: () => Effect.dieMessage("This stories command resolved no judge route"),
    onSome: Effect.succeed,
  }),
);

export const storyRunRoute = (route: StoryModelRoute) => ({
  provider: storyRouteProvider(route),
  model: storyRouteModel(route),
  reasoning: storyRouteReasoning(route),
});

export const storyJudgeIdentity = (promptVersion: string) =>
  Effect.map(storyJudgeRoute, (judge) => ({ ...storyRunRoute(judge), promptVersion }));
