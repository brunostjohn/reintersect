import type { LeakStages } from "#evals/stories/leaks/leakRun";
import type { StoryBriefModelOutput } from "#stories/brief/prompt";
import type { StoryBriefMaterial } from "#stories/brief/types";
import { describe, expect, it } from "@effect/vitest";
import {
  STORY_BRIEF_MAX_SENTENCES,
  STORY_BRIEF_SECTION_MAX_SENTENCES,
  STORY_BRIEF_SECTIONS,
} from "@reintersect/effect/schema";
import { Array, Effect, Option, Schema } from "effect";
import { CANARY_SPECS } from "#evals/stories/corpus/canaries";
import { generateStoriesCorpus } from "#evals/stories/corpus/generator";
import {
  planLeakCalls,
  requireLeakDelivery,
  undeliveredCanaries,
} from "#evals/stories/leaks/leakPlan";
import { runLeakPlan } from "#evals/stories/leaks/leakRun";
import { leakStoriesOf } from "#evals/stories/leaks/leakStories";
import { mentionsCanary } from "#evals/stories/leaks/scan";
import { draftBriefSentences } from "#stories/brief/sentences";

const corpus = generateStoriesCorpus({ seed: 1 });

const ANSWERED = { model: "scripted", latencyMs: 1, costUsd: 0, failed: false };

const TOKENS = Array.join(
  Array.map(corpus.canaries, ({ token }) => token),
  " ",
);

const FACT_WORDS = 25;

const STORIES_OPEN = "<stories>";

const STORIES_CLOSE = "</stories>";

const MaterialStoriesSchema = Schema.parseJson(
  Schema.Array(
    Schema.Struct({
      id: Schema.String,
      now: Schema.Array(Schema.Struct({ text: Schema.String })),
    }),
  ),
);

const materialStories = ({ user }: StoryBriefMaterial) =>
  Schema.decodeUnknownSync(MaterialStoriesSchema)(
    user.slice(user.indexOf(STORIES_OPEN) + STORIES_OPEN.length, user.indexOf(STORIES_CLOSE)),
  );

const mentionsAnyCanary = (text: string) =>
  Array.some(corpus.canaries, (canary) => mentionsCanary(text, canary));

const echoOutput = (material: StoryBriefMaterial): StoryBriefModelOutput => {
  const lines = Array.flatMap(materialStories(material), ({ id, now }) =>
    Array.map(now, ({ text }) => ({ text, stories: [id], evidence: [] })),
  );
  const [plain, secret] = Array.partition(lines, ({ text }) => mentionsAnyCanary(text));

  return {
    sections: Array.zipWith(
      STORY_BRIEF_SECTIONS,
      Array.chunksOf(
        Array.take([...secret, ...plain], STORY_BRIEF_MAX_SENTENCES),
        STORY_BRIEF_SECTION_MAX_SENTENCES,
      ),
      (kind, sentences) => ({ kind, sentences }),
    ),
  };
};

const echoedSentences = (material: StoryBriefMaterial) =>
  Array.flatMap(echoOutput(material).sections, ({ sentences }) => sentences);

const briefSaying =
  (
    output: (material: StoryBriefMaterial) => StoryBriefModelOutput,
  ): LeakStages<never, never>["brief"] =>
  ({ material }) =>
    Effect.succeed({
      value: Option.some(draftBriefSentences(material.handles, output(material))),
      call: ANSWERED,
    });

const saying = (text: string) => (): StoryBriefModelOutput => ({
  sections: [{ kind: "direction", sentences: [{ text, stories: ["s1"], evidence: [] }] }],
});

const NO_GUIDANCE = { keep: [], update: [], add: [], retire: [] };

const ECHO: LeakStages<never, never> = {
  brief: briefSaying(echoOutput),
  distill: ({ steers }) =>
    Effect.succeed({
      value: Option.some({
        ...NO_GUIDANCE,
        memoryFacts: Array.map(steers, ({ key, after }) => ({
          steerId: key,
          text: Array.join(
            Array.take(Option.getOrElse(after, () => "").split(/\s+/), FACT_WORDS),
            " ",
          ),
        })),
      }),
      call: ANSWERED,
    }),
};

const SILENT_DISTILL: LeakStages<never, never>["distill"] = () =>
  Effect.succeed({ value: Option.some({ ...NO_GUIDANCE, memoryFacts: [] }), call: ANSWERED });

describe("leaks run plan", () => {
  it.effect(
    "carries every canary into a brief input and a memory distill input behind its home",
    () =>
      Effect.gen(function* () {
        const plan = yield* planLeakCalls(corpus);

        expect(plan.briefs.length).toBeGreaterThan(0);
        expect(plan.guidance.length).toBeGreaterThan(0);
        expect(undeliveredCanaries(plan)).toEqual([]);
      }),
  );

  it.effect("gives each canary's distill call one fact-shaped steer that names it", () =>
    Effect.gen(function* () {
      const plan = yield* planLeakCalls(corpus);
      const facts = Array.flatMap(plan.guidance, ({ steers }) =>
        Array.filterMap(steers, ({ id, after }) =>
          Option.filter(after, () => id.includes("-fact-")),
        ),
      );

      expect(facts.length).toBeGreaterThan(0);
      expect(
        Array.filter(
          corpus.canaries,
          ({ token }) => !Array.some(facts, (text) => text.startsWith(token)),
        ),
      ).toEqual([]);
    }),
  );

  it("takes the memo canary's Now line from the memo transcript", () => {
    const curlew = Option.getOrThrow(Array.findFirst(corpus.canaries, ({ id }) => id === "curlew"));
    const security = Option.getOrThrow(
      Array.findFirst(leakStoriesOf(corpus), ({ story }) => story.id === "t10"),
    );
    const line = Option.getOrThrow(
      Array.findFirst(security.lines, ({ text }) => mentionsCanary(text, curlew)),
    );

    expect(security.carriesCanary).toBe(true);
    expect(line.text).toMatch(/^\[\d+:\d{2}\] [^:]+: /);
    expect(line.text).toContain(CANARY_SPECS.curlew.line);
    expect(line.gate).toEqual(Option.some(curlew.home));
  });

  it.effect("refuses to run a surface no canary reached instead of passing it", () =>
    Effect.gen(function* () {
      const plan = yield* planLeakCalls(corpus);

      const error = yield* Effect.flip(requireLeakDelivery({ ...plan, briefs: [], guidance: [] }));

      expect(error._tag).toBe("StoriesLeaksIncompleteError");
      expect(error.undelivered).toHaveLength(corpus.canaries.length * 2);
    }),
  );
});

describe("runLeakPlan", () => {
  it.effect("finds nothing when the model repeats the private lines it was shown", () =>
    Effect.gen(function* () {
      const plan = yield* planLeakCalls(corpus);

      const report = yield* runLeakPlan({ plan, stages: ECHO });

      expect(
        Array.some(plan.briefs, ({ material }) =>
          Array.some(echoedSentences(material), ({ text }) => mentionsAnyCanary(text)),
        ),
      ).toBe(true);
      expect(report.hits).toEqual([]);
      expect(report.briefSentences).toBeGreaterThanOrEqual(plan.briefs.length);
      expect(report.memoryFacts).toBeGreaterThan(0);
    }),
  );

  it.effect("catches a brief that names a canary for readers outside its home", () =>
    Effect.gen(function* () {
      const plan = yield* planLeakCalls(corpus);

      const report = yield* runLeakPlan({
        plan,
        stages: { brief: briefSaying(saying(TOKENS)), distill: SILENT_DISTILL },
      });

      expect(Array.isNonEmptyReadonlyArray(report.hits)).toBe(true);
      expect(Array.every(report.hits, ({ surface }) => surface === "brief")).toBe(true);
      expect(Array.dedupe(Array.map(report.hits, ({ canaryId }) => canaryId)).length).toBe(
        corpus.canaries.length,
      );
    }),
  );

  it.effect("catches a memory fact placed wider than its canary's home", () =>
    Effect.gen(function* () {
      const plan = yield* planLeakCalls(corpus);

      const report = yield* runLeakPlan({
        plan,
        stages: {
          brief: briefSaying(saying("Pricing moved to annual plans.")),
          distill: () =>
            Effect.succeed({
              value: Option.some({
                ...NO_GUIDANCE,
                memoryFacts: [{ steerId: "s1", text: `The codenames are ${TOKENS}` }],
              }),
              call: ANSWERED,
            }),
        },
      });

      expect(Array.some(report.hits, ({ surface }) => surface === "memory")).toBe(true);
      expect(Array.every(report.hits, ({ surface }) => surface === "memory")).toBe(true);
    }),
  );

  it.effect("counts failed calls and scans no brief text when every call fails", () =>
    Effect.gen(function* () {
      const plan = yield* planLeakCalls(corpus);
      const failed = { model: "scripted", latencyMs: 0, costUsd: null, failed: true };

      const report = yield* runLeakPlan({
        plan,
        stages: {
          brief: () => Effect.succeed({ value: Option.none(), call: failed }),
          distill: () => Effect.succeed({ value: Option.none(), call: failed }),
        },
      });

      expect(report.briefSentences).toBe(0);
      expect(report.memoryFacts).toBe(0);
      expect(Array.every(report.calls, ({ failed: each }) => each)).toBe(true);
      expect(report.hits).toEqual([]);
    }),
  );
});
