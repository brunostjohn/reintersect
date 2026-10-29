import { describe, expect, it } from "@effect/vitest";
import { probablyNamed } from "@reintersect/effect/calls";
import { Array, Option } from "effect";
import { generateStoriesCorpus } from "#evals/stories/corpus/generator";
import { corpusCallTopics, guessedVoices } from "#evals/stories/corpus/meetings";
import { corpusPersonId } from "#evals/stories/corpus/people";
import { corpusStoryUnits } from "#evals/stories/corpus/units";
import { corpusEvidenceDrafts, corpusSourceIndex } from "#evals/stories/write/evidence";
import { callUnitKey } from "#stories/units/types";

const corpus = generateStoriesCorpus({ seed: 1 });

const meetings = Array.filter(corpus.calls, ({ voices }) => Array.isNonEmptyReadonlyArray(voices));

const meeting = Option.getOrThrow(Array.head(meetings));

const guessed = Option.getOrThrow(Array.head(guessedVoices(meeting)));

const goldOf = (unitKey: string) =>
  Option.getOrThrow(Array.findFirst(corpus.units, (unit) => unit.unitKey === unitKey));

const unitText = Option.getOrThrow(
  Array.findFirst(
    corpusStoryUnits(corpus),
    ({ draft }) => draft.sourceKey === callUnitKey(meeting.id),
  ),
).text;

describe("corpus room meetings", () => {
  it("turns one public gold theme call into a meeting with one guessed voice", () => {
    const gold = goldOf(callUnitKey(meeting.id));

    expect(meetings).toHaveLength(1);
    expect(guessedVoices(meeting)).toHaveLength(1);
    expect(gold.role).toBe("theme");
    expect(Option.isNone(gold.gate)).toBe(true);
    expect(Option.isSome(meeting.summary)).toBe(true);
  });

  it("credits the guessed voice as probably through the production attribution", () => {
    expect(unitText).toContain(`${probablyNamed(guessed.speaker.name, true)}: `);

    for (const voice of meeting.voices) {
      if (voice.resolution === "confirmed") {
        expect(unitText).not.toContain(probablyNamed(voice.speaker.name, true));
      }
    }
  });

  it("marks the guessed voice probable on the call evidence that credits it", () => {
    const drafts = corpusEvidenceDrafts({
      index: corpusSourceIndex(corpus),
      units: [goldOf(callUnitKey(meeting.id))],
      since: Option.none(),
      until: Option.none(),
    });
    const credited = Option.getOrThrow(
      Array.findFirst(drafts, ({ excerpt }) =>
        excerpt.includes(`${probablyNamed(guessed.speaker.name, true)}:`),
      ),
    );

    expect(credited.kind).toBe("callSegment");
    expect(
      Array.some(
        credited.speakers ?? [],
        ({ personId, credit, name }) =>
          personId === corpusPersonId(guessed.speaker.id) &&
          credit === "probable" &&
          name === guessed.speaker.name,
      ),
    ).toBe(true);
  });

  it("keeps calls without voices uncredited", () => {
    const plain = Array.filter(
      corpus.calls,
      ({ voices, summary }) => voices.length === 0 && Option.isSome(summary),
    );

    expect(plain.length).toBeGreaterThan(0);

    for (const call of plain) {
      const topics = corpusCallTopics(call);
      const written = Option.match(call.summary, {
        onNone: () => [],
        onSome: (summary) =>
          Array.flatMap(summary.topics, ({ items }) => Array.map(items, ({ text }) => text)),
      });

      expect(Array.flatMap(topics, ({ items }) => items)).toEqual(written);
      expect(Array.every(topics, ({ speakers }) => speakers.length === 0)).toBe(true);
    }
  });
});
