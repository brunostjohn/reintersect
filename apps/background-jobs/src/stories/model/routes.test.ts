import { describe, expect, it } from "@effect/vitest";
import { Array, Cause, ConfigProvider, Effect, Exit, Option } from "effect";
import {
  DEFAULT_STORY_ROUTES,
  loadStoryTaskRoute,
  openRouterStoryRoute,
  STORY_CROSS_PROVIDER_MODEL,
  STORY_FRONTIER_MODEL,
  STORY_LIGHT_MODEL,
  STORY_TASKS,
  StoryModelRouter,
  storyFallbackRoute,
  storyRouteModel,
  storyRouteProvider,
} from "#stories/model/routes";

const withConfig = (entries: Record<string, string>) =>
  Effect.withConfigProvider(ConfigProvider.fromMap(new Map(Object.entries(entries))));

const FALLBACK = openRouterStoryRoute(STORY_CROSS_PROVIDER_MODEL, "medium");

const LIGHT_FALLBACK = openRouterStoryRoute(STORY_FRONTIER_MODEL, "low");

describe("loadStoryTaskRoute", () => {
  it.effect("serves each task's default OpenRouter route when nothing is overridden", () =>
    Effect.gen(function* () {
      const routes = yield* Effect.forEach(STORY_TASKS, loadStoryTaskRoute);

      expect(routes).toStrictEqual(Array.map(STORY_TASKS, (task) => DEFAULT_STORY_ROUTES[task]));
      expect(DEFAULT_STORY_ROUTES).toMatchObject({
        theme: {
          primary: openRouterStoryRoute(STORY_FRONTIER_MODEL, "low"),
          fallback: Option.some(FALLBACK),
        },
        assign: {
          primary: openRouterStoryRoute(STORY_LIGHT_MODEL, "low"),
          fallback: Option.some(LIGHT_FALLBACK),
        },
        write: {
          primary: openRouterStoryRoute(STORY_FRONTIER_MODEL, "medium"),
          fallback: Option.some(FALLBACK),
        },
        label: {
          primary: openRouterStoryRoute(STORY_FRONTIER_MODEL, "high"),
          fallback: Option.some(FALLBACK),
        },
      });
    }).pipe(withConfig({})),
  );

  it.effect("reads the model and reasoning overrides per task and keeps the default fallback", () =>
    Effect.gen(function* () {
      const write = yield* loadStoryTaskRoute("write");
      const theme = yield* loadStoryTaskRoute("theme");

      expect(write).toStrictEqual({
        primary: openRouterStoryRoute("openai/gpt-6-luna", "high"),
        fallback: Option.some(FALLBACK),
      });
      expect(theme).toStrictEqual(DEFAULT_STORY_ROUTES.theme);
    }).pipe(
      withConfig({
        AI_STORIES_WRITE_MODEL: "openai/gpt-6-luna",
        AI_STORIES_WRITE_REASONING: "high",
      }),
    ),
  );

  it.effect("dies on a reasoning effort OpenRouter doesn't accept", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(loadStoryTaskRoute("theme"));

      expect(Exit.isFailure(exit) && Cause.isDie(exit.cause)).toBe(true);
    }).pipe(withConfig({ AI_STORIES_THEME_REASONING: "none" })),
  );

  it.effect("asks the provided router instead of the OpenRouter config", () =>
    Effect.gen(function* () {
      const routed = {
        primary: openRouterStoryRoute("eval/model", "low"),
        fallback: Option.none(),
      };

      const route = yield* loadStoryTaskRoute("write").pipe(
        Effect.provideService(StoryModelRouter, { route: () => Effect.succeed(routed) }),
      );

      expect(route).toStrictEqual(routed);
    }).pipe(withConfig({ AI_STORIES_WRITE_MODEL: "openai/gpt-6-luna" })),
  );
});

describe("storyFallbackRoute", () => {
  it("falls back to another provider by default and only to a different model", () => {
    expect(storyFallbackRoute(DEFAULT_STORY_ROUTES.write)).toStrictEqual(Option.some(FALLBACK));
    expect(storyFallbackRoute(DEFAULT_STORY_ROUTES.theme)).toStrictEqual(Option.some(FALLBACK));
    expect(storyFallbackRoute(DEFAULT_STORY_ROUTES.assign)).toStrictEqual(
      Option.some(LIGHT_FALLBACK),
    );
    expect(
      storyFallbackRoute({
        ...DEFAULT_STORY_ROUTES.write,
        primary: openRouterStoryRoute(STORY_CROSS_PROVIDER_MODEL, "medium"),
      }),
    ).toStrictEqual(Option.none());
    expect(
      storyFallbackRoute({ primary: DEFAULT_STORY_ROUTES.write.primary, fallback: Option.none() }),
    ).toStrictEqual(Option.none());
  });
});

describe("story route labels", () => {
  it("names an OpenRouter route by its slug and provider", () => {
    const route = DEFAULT_STORY_ROUTES.write.primary;

    expect(storyRouteModel(route)).toBe(STORY_FRONTIER_MODEL);
    expect(storyRouteProvider(route)).toBe("OpenRouter");
  });
});
