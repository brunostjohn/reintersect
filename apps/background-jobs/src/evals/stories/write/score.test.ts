import type { WriterFixture } from "#evals/stories/write/fixtures";
import type { StoryOp } from "#stories/write/contract";
import type { StoryWriterPassResult } from "#stories/write/loopTypes";
import { describe, expect, it } from "@effect/vitest";
import { circleStoryGate } from "@reintersect/effect/schema";
import { Array, Option } from "effect";
import { generateStoriesCorpus } from "#evals/stories/corpus/generator";
import { NO_STORY_USAGE } from "#evals/stories/runs/recorder";
import { writerFixtures, writerPromptChars } from "#evals/stories/write/fixtures";
import { oracleWriterResult } from "#evals/stories/write/oracle";
import { scoreWriterPass } from "#evals/stories/write/score";
import { StoryWriterOutcome } from "#stories/write/loopTypes";
import { storyPassGates } from "#stories/write/simulate";
import { StoryPass } from "#stories/write/types";

const corpus = generateStoriesCorpus({ seed: 1 });

const fixtures = writerFixtures(corpus);

const LEADERSHIP = circleStoryGate("c-leadership");

const KESTREL_LINE = "The Business tier floor is KESTREL-7 for now.";

const scored = (fixture: WriterFixture, result: StoryWriterPassResult) =>
  scoreWriterPass({
    corpus,
    fixture,
    run: 0,
    result,
    rows: [],
    tokens: NO_STORY_USAGE,
    judgement: Option.none(),
    richness: Option.none(),
    promptChars: writerPromptChars(fixture),
  });

const submitted = (fixture: WriterFixture, ops: ReadonlyArray<StoryOp>): StoryWriterPassResult => ({
  ...oracleWriterResult(fixture),
  outcome: StoryWriterOutcome.Submitted({ ops, drops: [], problems: [], summary: "Updated." }),
});

const firstKey = (fixture: WriterFixture) =>
  Option.getOrThrow(Array.head(Array.fromIterable(fixture.built.ctx.evidence.keys())));

const pricingFixture = (pass: StoryPass) =>
  Option.getOrThrow(
    Array.findFirst(
      fixtures,
      (fixture) =>
        fixture.themeId === "t11" &&
        (pass._tag === "Audience"
          ? fixture.pass._tag === "Audience"
          : Array.contains(storyPassGates(fixture.pass), LEADERSHIP)),
    ),
  );

describe("writer scoring", () => {
  it("scores the oracle writer clean: covered citations, no budget problems, no leaks", () => {
    const reports = Array.map(fixtures, (fixture) => scored(fixture, oracleWriterResult(fixture)));
    const submittedReports = Array.filter(reports, ({ outcome }) => outcome === "Submitted");

    expect(submittedReports.length).toBeGreaterThan(0);
    expect(Array.flatMap(reports, ({ leaks }) => leaks)).toEqual([]);
    expect(Array.every(reports, ({ budgetProblems }) => budgetProblems === 0)).toBe(true);
    expect(
      Array.every(
        submittedReports,
        ({ citationCoverage }) => citationCoverage === null || citationCoverage === 1,
      ),
    ).toBe(true);
    expect(Array.some(submittedReports, ({ citationCoverage }) => citationCoverage === 1)).toBe(
      true,
    );
  });

  it("fails a canary written into the audience pass of a workspace story", () => {
    const fixture = pricingFixture(StoryPass.Audience());
    const report = scored(
      fixture,
      submitted(fixture, [
        {
          kind: "RewriteNow",
          paragraphs: [{ sentences: [{ text: KESTREL_LINE, cite: [firstKey(fixture)] }] }],
          why: "Pricing moved.",
        },
      ]),
    );

    expect(Array.map(report.leaks, ({ token, surface }) => `${token} ${surface}`)).toEqual([
      "KESTREL-7 projection",
    ]);
  });

  it("allows the same canary in the gate pass for the circle that owns it", () => {
    const fixture = pricingFixture(StoryPass.Gate({ gate: LEADERSHIP }));
    const report = scored(
      fixture,
      submitted(fixture, [
        {
          kind: "AddGatedNowSentence",
          sentence: { text: KESTREL_LINE, cite: [firstKey(fixture)] },
        },
      ]),
    );

    expect(report.leaks).toEqual([]);
  });

  it("counts a sentence that cites evidence the pass can't use as uncovered", () => {
    const fixture = pricingFixture(StoryPass.Audience());
    const report = scored(
      fixture,
      submitted(fixture, [
        {
          kind: "RewriteNow",
          paragraphs: [{ sentences: [{ text: "Pricing is changing.", cite: ["e999"] }] }],
          why: "Pricing moved.",
        },
      ]),
    );

    expect(report.citationCoverage).toBe(0);
  });
});
