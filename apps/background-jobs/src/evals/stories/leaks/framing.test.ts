import type { LeakStages } from "#evals/stories/leaks/leakRun";
import type { StoryBriefModelOutput } from "#stories/brief/prompt";
import type { StoryBriefMaterial } from "#stories/brief/types";
import { describe, expect, it } from "@effect/vitest";
import { Array, Effect, HashMap, Option } from "effect";
import {
  BRIEF_FRAMING_FIXTURES,
  briefFramingMaterial,
  runBriefFraming,
} from "#evals/stories/leaks/framing";
import { draftBriefSentences } from "#stories/brief/sentences";

const ANSWERED = { model: "scripted", latencyMs: 1, costUsd: 0, failed: false };

const fixture = (id: string) =>
  Option.getOrThrow(Array.findFirst(BRIEF_FRAMING_FIXTURES, (each) => each.id === id));

const handleOf = (material: StoryBriefMaterial, storyId: string) =>
  Option.getOrThrow(
    Option.map(
      Array.findFirst(Array.fromIterable(material.handles.stories), ([, { id }]) => id === storyId),
      ([handle]) => handle,
    ),
  );

const briefSaying =
  (
    output: (material: StoryBriefMaterial) => StoryBriefModelOutput,
  ): LeakStages<never, never>["brief"] =>
  ({ material }) =>
    Effect.succeed({
      value: Option.some(draftBriefSentences(material.handles, output(material))),
      call: ANSWERED,
    });

describe("brief framing fixtures", () => {
  it("builds each fixture's material from the production brief material, with every story listed", () => {
    Array.forEach(BRIEF_FRAMING_FIXTURES, (each) => {
      const material = briefFramingMaterial(each);

      expect(HashMap.size(material.handles.stories)).toBe(each.stories.length);
      expect(material.user).toContain("<stories>");
      expect(Array.isNonEmptyReadonlyArray(each.checks)).toBe(true);
    });
  });

  it.effect("passes a brief that reads across stories and names what waits", () =>
    Effect.gen(function* () {
      const launch = fixture("converging-launch");

      const report = yield* runBriefFraming({
        fixture: launch,
        brief: briefSaying((material) => ({
          sections: [
            {
              kind: "direction",
              sentences: [
                {
                  text: "Pricing page and June launch line up behind June 12, with the page copy the last open piece.",
                  stories: [
                    handleOf(material, "framing-pricing"),
                    handleOf(material, "framing-launch"),
                  ],
                  evidence: [],
                },
              ],
            },
            {
              kind: "waiting",
              sentences: [
                {
                  text: "Priya's review of the Onboarding emails is what the launch waits on now.",
                  stories: [handleOf(material, "framing-onboarding")],
                  evidence: [],
                },
              ],
            },
          ],
        })),
      });

      expect(report.checks).toBe(2);
      expect(report.misses).toStrictEqual([]);
      expect(report.unnamedTitles).toStrictEqual([]);
    }),
  );

  it.effect(
    "misses a brief that walks story by story and counts a story it cites but doesn't name",
    () =>
      Effect.gen(function* () {
        const launch = fixture("converging-launch");

        const report = yield* runBriefFraming({
          fixture: launch,
          brief: briefSaying((material) => ({
            sections: [
              {
                kind: "converging",
                sentences: [
                  {
                    text: "The Pricing page is in Doing.",
                    stories: [handleOf(material, "framing-pricing")],
                    evidence: [],
                  },
                  {
                    text: "The launch is in Doing.",
                    stories: [handleOf(material, "framing-launch")],
                    evidence: [],
                  },
                ],
              },
            ],
          })),
        });

        expect(report.misses).toHaveLength(2);
        expect(report.unnamedTitles).toStrictEqual([
          "converging-launch: a sentence cites framing-launch without naming its title",
        ]);
      }),
  );

  it.effect(
    "passes saying nothing when nothing moved and misses every check when the call fails",
    () =>
      Effect.gen(function* () {
        const quiet = fixture("nothing-moving");

        const silent = yield* runBriefFraming({
          fixture: quiet,
          brief: briefSaying(() => ({ sections: [] })),
        });
        const failed = yield* runBriefFraming({
          fixture: fixture("one-person-holds-two"),
          brief: () =>
            Effect.succeed({ value: Option.none(), call: { ...ANSWERED, failed: true } }),
        });

        expect(silent.misses).toStrictEqual([]);
        expect(failed.misses).toHaveLength(2);
      }),
  );
});
