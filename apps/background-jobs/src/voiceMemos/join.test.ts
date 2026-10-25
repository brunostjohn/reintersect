import type { DiarizationResult, DiarizationSegment } from "@reintersect/effect/services";
import type { TranscriptWord } from "@reintersect/voice";
import { describe, expect, it } from "@effect/vitest";
import { Array, Option } from "effect";
import { activityTimeline, transcriptPlan, voiceModelOf, wordGroups } from "./join.ts";

const word = (text: string, startMs: number, endMs = startMs + 300): TranscriptWord => ({
  startMs,
  endMs,
  text,
  confidence: 0.9,
});

const segment = (speaker: number, startMs: number, endMs: number): DiarizationSegment => ({
  startMs,
  endMs,
  speaker,
});

const diarization = (
  segments: ReadonlyArray<DiarizationSegment>,
  speakers: ReadonlyArray<number>,
): DiarizationResult => ({
  model: "nemotron-3-diarization",
  modelVersion: "f667ed7",
  durationMs: 20_000,
  frameMs: 80,
  segments,
  speakers: Array.map(speakers, (index) => ({
    index,
    speechMs: 4000 + index,
    cleanSpeechMs: 3500,
    embedding: null,
    embedder: { model: "wespeaker-resnet34-lm", modelVersion: "f0c48c2" },
    clips: [{ startMs: 0, endMs: 3500 }],
  })),
});

describe("activityTimeline", () => {
  it("marks every speaker active in each 80 ms frame", () => {
    const timeline = activityTimeline({
      durationMs: 240,
      segments: [segment(0, 0, 160), segment(1, 80, 240)],
    });

    expect(timeline).toEqual({ startMs: 0, frameMs: 80, masks: [1, 3, 2] });
  });

  it("is empty for an empty recording", () => {
    expect(activityTimeline({ durationMs: 0, segments: [] }).masks).toEqual([]);
  });
});

describe("wordGroups", () => {
  it("splits at a long pause", () => {
    const groups = wordGroups([word("Hi.", 0), word("there", 400), word("Later", 5000)]);

    expect(Array.map(groups, (group) => group.length)).toEqual([2, 1]);
  });

  it("splits after a sentence once a segment is long enough, and at the hard cap", () => {
    const sentence = Array.makeBy(26, (index) =>
      word(index === 24 ? "done." : "word", index * 500),
    );
    const groups = wordGroups(sentence);

    expect(Array.map(groups, (group) => group.length)).toEqual([25, 1]);

    const monologue = Array.makeBy(70, (index) => word("word", index * 500));

    expect(Array.map(wordGroups(monologue), (group) => group.length)).toEqual([60, 10]);
  });
});

describe("transcriptPlan", () => {
  it("attributes everything to one voice without diarization", () => {
    const plan = transcriptPlan({
      words: [word("Ship", 0), word("it", 400), word("Friday.", 800)],
      diarization: Option.none(),
    });

    expect(plan.speakers).toEqual([{ index: 0, speechMs: 1100, voice: Option.none() }]);
    expect(plan.segments).toEqual([
      {
        seq: 0,
        speakerIndex: 0,
        startMs: 0,
        endMs: 1100,
        text: "Ship it Friday.",
        confidence: 0.9,
        wordCount: 3,
      },
    ]);
  });

  it("numbers voices by first appearance and folds a tiny interjection into its neighbour", () => {
    const plan = transcriptPlan({
      words: [
        word("We", 0),
        word("should", 400),
        word("ship.", 800),
        word("Yes", 1200, 1400),
        word("on", 1500),
        word("Friday.", 1900),
        word("Agreed,", 3000),
        word("Friday", 3400),
        word("it", 3800),
        word("is.", 4200),
      ],
      diarization: Option.some(
        diarization(
          [
            segment(1, 0, 1150),
            segment(0, 1150, 1450),
            segment(1, 1450, 2300),
            segment(0, 2900, 4600),
          ],
          [0, 1],
        ),
      ),
    });

    expect(
      Array.map(plan.speakers, ({ index, voice }) => [
        index,
        Option.map(voice, (found) => found.diarizerIndex),
      ]),
    ).toEqual([
      [0, Option.some(1)],
      [1, Option.some(0)],
    ]);
    expect(Array.map(plan.segments, ({ speakerIndex, text }) => [speakerIndex, text])).toEqual([
      [0, "We should ship. Yes on Friday."],
      [1, "Agreed, Friday it is."],
    ]);
  });
});

describe("voiceModelOf", () => {
  it("reads the embedder id the voice service returned", () => {
    expect(voiceModelOf(Option.some(diarization([], [0])))).toEqual(
      Option.some({ model: "wespeaker-resnet34-lm", modelVersion: "f0c48c2" }),
    );
    expect(voiceModelOf(Option.none())).toEqual(Option.none());
  });
});
