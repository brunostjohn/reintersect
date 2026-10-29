import type { SegmentSentence } from "./sentences.ts";
import { describe, expect, it } from "@effect/vitest";
import { Array, Option } from "effect";
import { CIRCLE_GATE, evidence, evidenceMap, words } from "#stories/write/testFixtures";
import {
  acceptedParagraphs,
  judgeSegment,
  paragraphsText,
  rewriteProblems,
  SegmentVerdict,
  STORY_SEGMENT_MAX_WORDS,
  segmentProblems,
} from "./segmentText.ts";

const SCOPE = {
  evidence: evidenceMap([evidence("e1"), evidence("e2", { gate: CIRCLE_GATE }), evidence("a1")]),
  covered: (gate: string | null) => gate === null,
};

const sentence = (text: string, cites: ReadonlyArray<string>, paragraph = 0): SegmentSentence => ({
  start: 0,
  paragraph,
  text,
  cites,
});

const verdicts = (sentences: ReadonlyArray<SegmentSentence>) =>
  Array.map(judgeSegment(SCOPE, sentences), ({ text, verdict }) => ({
    text,
    verdict: SegmentVerdict.$match(verdict, {
      Accepted: ({ voice }) => (Array.isNonEmptyReadonlyArray(voice) ? "voice" : "accepted"),
      Held: ({ hold }) => hold,
    }),
  }));

describe("judgeSegment", () => {
  it("accepts cited, covered sentences and scrubs their dashes", () => {
    expect(
      verdicts([sentence("The launch moved — to Friday.", ["e1"]), sentence("Bo agreed.", ["a1"])]),
    ).toStrictEqual([
      { text: "The launch moved, to Friday.", verdict: "accepted" },
      { text: "Bo agreed.", verdict: "accepted" },
    ]);
  });

  it("holds uncited, unknown and uncovered sentences", () => {
    expect(
      verdicts([
        sentence("Nothing backs this.", []),
        sentence("A made up key.", ["e9"]),
        sentence("A private detail.", ["e2"]),
      ]),
    ).toStrictEqual([
      { text: "Nothing backs this.", verdict: "uncited" },
      { text: "A made up key.", verdict: "unknownCite" },
      { text: "A private detail.", verdict: "uncoveredCite" },
    ]);
  });

  it("holds sentences past the word budget", () => {
    const long = words(STORY_SEGMENT_MAX_WORDS - 2);

    expect(
      Array.map(
        verdicts([sentence(long, ["e1"]), sentence("One sentence too many here.", ["e1"])]),
        ({ verdict }) => verdict,
      ),
    ).toStrictEqual(["accepted", "sectionBudget"]);
  });

  it("flags voice problems on accepted sentences", () => {
    expect(verdicts([sentence("We need to delve into the launch.", ["e1"])])).toStrictEqual([
      { text: "We need to delve into the launch.", verdict: "voice" },
    ]);
  });

  it("holds a sentence that credits a guessed voice without probably and names it in the repair", () => {
    const scope = {
      ...SCOPE,
      evidence: evidenceMap([
        evidence("e7", {
          kind: "callSegment",
          speakers: [
            {
              name: "Fabia Rossi",
              personId: "person_fabia",
              credit: "probable",
              labeledAt: Option.none(),
            },
          ],
        }),
      ]),
    };
    const judged = judgeSegment(scope, [
      sentence("Fabia wants Friday.", ["e7"]),
      sentence("Probably Fabia wants Friday.", ["e7"]),
    ]);

    expect(
      Array.map(judged, ({ verdict }) =>
        SegmentVerdict.$match(verdict, { Accepted: () => "accepted", Held: ({ hold }) => hold }),
      ),
    ).toStrictEqual(["speakerCredit", "accepted"]);
    expect(segmentProblems(judged)).toStrictEqual([
      '"Fabia wants Friday." credits Fabia Rossi from e7, but that voice is only a guess. Write "probably Fabia Rossi" in this sentence.',
    ]);
  });
});

describe("acceptedParagraphs", () => {
  it("groups accepted sentences by paragraph and drops held ones", () => {
    const paragraphs = acceptedParagraphs(
      judgeSegment(SCOPE, [
        sentence("The launch moved.", ["e1"], 0),
        sentence("Nothing backs this.", [], 0),
        sentence("Bo agreed.", ["a1"], 1),
      ]),
    );

    expect(paragraphs).toStrictEqual([
      { sentences: [{ text: "The launch moved.", cite: ["e1"] }] },
      { sentences: [{ text: "Bo agreed.", cite: ["a1"] }] },
    ]);
    expect(paragraphsText(paragraphs)).toBe("The launch moved.\nBo agreed.");
  });
});

describe("segment problems", () => {
  it("lists every held sentence and voice problem for the rewrite", () => {
    const problems = segmentProblems(
      judgeSegment(SCOPE, [
        sentence("Nothing backs this.", []),
        sentence("We delve here.", ["e1"]),
      ]),
    );

    expect(problems).toHaveLength(2);
    expect(problems[0]).toContain("cites nothing");
  });

  it("checks the rewrite's shape, citations and single sentences", () => {
    expect(rewriteProblems(SCOPE, [])).toStrictEqual(["Write 1 to 3 paragraphs."]);
    expect(
      rewriteProblems(SCOPE, [
        { sentences: [{ text: "The launch moved. Bo agreed.", cite: ["e1"] }] },
      ]),
    ).toStrictEqual(['"The launch moved. Bo agreed." holds more than one sentence. Split it.']);
    expect(
      rewriteProblems(SCOPE, [{ sentences: [{ text: "The launch moved.", cite: ["e1"] }] }]),
    ).toStrictEqual([]);
  });
});
