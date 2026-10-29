import { describe, expect, it } from "@effect/vitest";
import { probablyNamed } from "@reintersect/effect/calls";
import { Array, Effect, Option } from "effect";
import { generateStoriesCorpus } from "#evals/stories/corpus/generator";
import { writerFixtures } from "#evals/stories/write/fixtures";
import { meetingFixture, meetingTarget } from "#evals/stories/write/voiceCredits";
import { failOnVoiceChecks, voiceWriterChecks } from "#evals/stories/write/voiceFixtures";
import { relabeledCorpus } from "#evals/stories/write/voiceRelabel";
import { callUnitKey } from "#stories/units/types";

const corpus = generateStoriesCorpus({ seed: 1 });

const checks = voiceWriterChecks(corpus);

const checkOf = (name: string) =>
  Option.getOrThrow(Array.findFirst(checks, ({ id }) => id.endsWith(`:${name}`)));

const target = Option.getOrThrow(meetingTarget(corpus));

describe("voice writer fixtures", () => {
  it("finds the audience writer fixture that cites the meeting's guessed voice", () => {
    const found = Option.getOrThrow(meetingFixture(writerFixtures(corpus), target));

    expect(found.fixture.pass._tag).toBe("Audience");
    expect(found.entry.sourceKey).toBe(callUnitKey(target.call.id));
    expect(found.entry.excerpt).toContain(`${probablyNamed(target.voice.speaker.name, true)}:`);
    expect(Array.map(checks, ({ id }) => id.slice(id.lastIndexOf(":") + 1))).toEqual([
      "carried",
      "unhedged",
      "hedged",
      "relabel",
    ]);
  });

  it("hands the writer the guessed voice as a probable speaker", () => {
    expect(checkOf("carried")).toMatchObject({ passed: true });
  });

  it("rejects a sentence that credits the guessed voice without probably", () => {
    expect(checkOf("unhedged")).toMatchObject({ passed: true });
  });

  it("accepts the same credit with probably", () => {
    expect(checkOf("hedged")).toMatchObject({ passed: true });
  });

  it("renders the relabel cause and expects the revision to drop probably", () => {
    expect(checkOf("relabel")).toMatchObject({ passed: true });
  });

  it("confirms only the guessed voice in the relabeled corpus", () => {
    const relabeled = relabeledCorpus(corpus, target);
    const call = Option.getOrThrow(
      Array.findFirst(relabeled.calls, ({ id }) => id === target.call.id),
    );

    expect(Array.map(call.voices, ({ resolution }) => resolution)).toEqual(
      Array.map(target.call.voices, () => "confirmed"),
    );
    expect(
      Option.isSome(
        Option.flatMap(
          Array.findFirst(call.voices, ({ id }) => id === target.voice.id),
          ({ labeledAtMs }) => labeledAtMs,
        ),
      ),
    ).toBe(true);
  });

  it.effect("fails the dry run with every failed check", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(
        failOnVoiceChecks([
          { id: "1:t02:w8:story:carried", passed: false, detail: "no probable speaker" },
          { id: "1:t02:w8:story:hedged", passed: true, detail: "ok" },
        ]),
      );

      expect(error._tag).toBe("StoriesVoiceFixtureError");
      expect(error.failures).toEqual(["1:t02:w8:story:carried: no probable speaker"]);
    }),
  );
});
