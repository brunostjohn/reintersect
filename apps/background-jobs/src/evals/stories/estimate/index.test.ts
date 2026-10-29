import type { PlannedStoryCalls } from "#evals/stories/types";
import { describe, expect, it } from "@effect/vitest";
import { Array, Effect, HashMap, Option } from "effect";
import { generateStoriesCorpus } from "#evals/stories/corpus/generator";
import {
  priceStoryCalls,
  renderStoryEstimate,
  STORY_SUITE_PLANS,
} from "#evals/stories/estimate/index";
import { staticEstimateModels } from "#evals/stories/estimate/models";
import { storyWallTimeSeconds } from "#evals/stories/estimate/wallTime";
import { WRITER_REPAIR_FACTOR } from "#evals/stories/estimate/writer";
import { BRIEF_FRAMING_FIXTURES } from "#evals/stories/leaks/framing";
import { planLeakCalls } from "#evals/stories/leaks/leakPlan";
import { STORY_JUDGE_MODEL, STORY_OPENROUTER_BAKE_OFF_MODELS } from "#evals/stories/models";
import { STORY_SUITES } from "#evals/stories/types";
import { writerFixtures } from "#evals/stories/write/fixtures";
import { gateOverlapFixtures } from "#evals/stories/write/gateOverlapFixtures";
import { statusFixtures } from "#evals/stories/write/statusFixtures";

const corpora = [generateStoriesCorpus({ seed: 1 })] as const;

const OPENROUTER = Option.some("OpenRouter" as const);

const openRouterModels = (suite: (typeof STORY_SUITES)[number]) =>
  staticEstimateModels({ suite, provider: OPENROUTER });

const subscriptionModels = (suite: (typeof STORY_SUITES)[number]) =>
  staticEstimateModels({ suite, provider: Option.none() });

const plannedRow = (overrides: Partial<PlannedStoryCalls>): PlannedStoryCalls => ({
  label: "a",
  model: "known",
  reasoning: "low",
  route: "openrouter",
  kind: "run",
  calls: 2,
  inputTokens: 1000,
  outputTokens: 100,
  ...overrides,
});

describe("stories estimate", () => {
  it.effect("plans calls and tokens for every suite from the corpus on both routes", () =>
    Effect.gen(function* () {
      const plans = yield* Effect.forEach(STORY_SUITES, (suite) =>
        Effect.all([
          STORY_SUITE_PLANS[suite]({ corpora, runs: 1, models: openRouterModels(suite) }),
          STORY_SUITE_PLANS[suite]({ corpora, runs: 1, models: subscriptionModels(suite) }),
        ]),
      );

      for (const planned of Array.flatten(plans)) {
        expect(planned.length).toBeGreaterThan(0);
        expect(Array.every(planned, ({ calls, inputTokens }) => calls > 0 && inputTokens > 0)).toBe(
          true,
        );
      }
    }),
  );

  it.effect(
    "plans the theme judge for every OpenRouter bake-off model from the oracle replay",
    () =>
      Effect.gen(function* () {
        const planned = yield* STORY_SUITE_PLANS.themes({
          corpora,
          runs: 2,
          models: openRouterModels("themes"),
        });
        const judge = Array.filter(planned, ({ label }) => label.startsWith("theme judge (oracle"));

        expect(Array.map(judge, ({ model }) => model)).toEqual([
          ...STORY_OPENROUTER_BAKE_OFF_MODELS,
        ]);
        expect(Array.every(judge, ({ calls }) => calls > 0 && calls % 2 === 0)).toBe(true);
      }),
  );

  it.effect("keeps embeddings on OpenRouter when the theme judge runs on the subscription", () =>
    Effect.gen(function* () {
      const planned = yield* STORY_SUITE_PLANS.themes({
        corpora,
        runs: 1,
        models: subscriptionModels("themes"),
      });
      const routes = Array.dedupe(Array.map(planned, ({ route }) => route));
      const embeddings = Array.filter(planned, ({ label }) => label.startsWith("unit embeddings"));

      expect(routes).toEqual(["subscription", "openrouter"]);
      expect(Array.map(embeddings, ({ route }) => route)).toEqual(["openrouter"]);
    }),
  );

  it.effect("plans the writer on Codex only for a subscription write run", () =>
    Effect.gen(function* () {
      const planned = yield* STORY_SUITE_PLANS.write({
        corpora,
        runs: 1,
        models: subscriptionModels("write"),
      });
      const writer = Array.filter(planned, ({ label }) => label.startsWith("writer pass"));

      expect(Array.map(writer, ({ model }) => model)).toEqual(["gpt-6.1-sol"]);
    }),
  );

  it.effect("plans one writer pass per fixture and one judge call per pass and model", () =>
    Effect.gen(function* () {
      const planned = yield* STORY_SUITE_PLANS.write({
        corpora,
        runs: 1,
        models: openRouterModels("write"),
      });
      const fixtures = [
        ...writerFixtures(corpora[0]),
        ...statusFixtures(),
        ...gateOverlapFixtures(),
      ];
      const judge = Array.filter(planned, ({ label }) => label.startsWith("faithfulness judge"));
      const richness = Array.filter(planned, ({ label }) => label.startsWith("richness judge"));
      const calibration = Array.filter(planned, ({ kind }) => kind === "calibration");

      expect(fixtures.length).toBeGreaterThan(statusFixtures().length);
      expect(judge).toHaveLength(STORY_OPENROUTER_BAKE_OFF_MODELS.length);
      expect(richness).toHaveLength(STORY_OPENROUTER_BAKE_OFF_MODELS.length);
      expect(
        Array.every(
          [...judge, ...richness],
          ({ calls, model }) => calls === fixtures.length && model === STORY_JUDGE_MODEL,
        ),
      ).toBe(true);
      expect(calibration).toHaveLength(1);
    }),
  );

  it.effect("plans the leaks run from the brief groups and distill calls the runner makes", () =>
    Effect.gen(function* () {
      const plan = yield* planLeakCalls(corpora[0]);
      const planned = yield* STORY_SUITE_PLANS.leaks({
        corpora,
        runs: 2,
        models: subscriptionModels("leaks"),
      });

      expect(Array.map(planned, ({ label }) => label)).toEqual([
        "per-viewer brief",
        "brief framing fixture",
        "story memory distill",
      ]);
      expect(Array.map(planned, ({ calls }) => calls)).toEqual([
        Math.ceil(plan.briefs.length * 2 * WRITER_REPAIR_FACTOR),
        Math.ceil(BRIEF_FRAMING_FIXTURES.length * 2 * WRITER_REPAIR_FACTOR),
        Math.ceil(plan.guidance.length * 2 * WRITER_REPAIR_FACTOR),
      ]);
      expect(Array.every(planned, ({ route }) => route === "subscription")).toBe(true);
    }),
  );

  it.effect("scales with runs", () =>
    Effect.gen(function* () {
      const models = openRouterModels("write");
      const once = yield* STORY_SUITE_PLANS.write({ corpora, runs: 1, models });
      const thrice = yield* STORY_SUITE_PLANS.write({ corpora, runs: 3, models });

      const judgeCalls = (rows: typeof once) =>
        Array.map(
          Array.filter(rows, ({ label }) => label.startsWith("faithfulness judge")),
          ({ calls }) => calls,
        );

      expect(judgeCalls(thrice)).toEqual(Array.map(judgeCalls(once), (calls) => calls * 3));
    }),
  );

  it("prices OpenRouter rows from the catalogue and leaves unknown models unpriced", () => {
    const priced = priceStoryCalls(
      [plannedRow({}), plannedRow({ label: "b", model: "unknown", calls: 1 })],
      HashMap.make(["known", { prompt: 0.000_001, completion: 0.000_01 }] as const),
    );

    expect(Array.map(priced, ({ usd }) => Option.map(usd, (value) => value.toFixed(4)))).toEqual([
      Option.some("0.0020"),
      Option.none(),
    ]);

    const rendered = renderStoryEstimate({
      suite: "themes",
      seeds: [1],
      runs: 1,
      priced,
      concurrency: 2,
    });

    expect(rendered).toContain("nothing was run");
    expect(rendered).toContain("price unknown");
    expect(rendered).toContain("Bruno's go");
    expect(rendered).toContain("wall time");
  });

  it("prices a subscription row at $0 without a catalogue entry", () => {
    const priced = priceStoryCalls(
      [plannedRow({ model: "gpt-6.1-sol", route: "subscription" })],
      HashMap.empty(),
    );

    expect(Array.map(priced, ({ usd }) => usd)).toEqual([Option.some(0)]);

    const rendered = renderStoryEstimate({
      suite: "write",
      seeds: [1],
      runs: 1,
      priced,
      concurrency: 2,
    });

    expect(rendered).toContain("$0 on the subscription");
    expect(rendered).toContain("OpenRouter total: about $0.00");
    expect(rendered).not.toContain("Bruno's go");
  });

  it("spreads the expected wall time over the concurrency", () => {
    const rows = [plannedRow({ calls: 10, outputTokens: 5000 })];

    expect(storyWallTimeSeconds(rows, 1)).toBe(140);
    expect(storyWallTimeSeconds(rows, 2)).toBe(70);
  });
});
