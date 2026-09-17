import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit, Option } from "effect";
import {
  decodeLocomoPlusCases,
  parseLocomoPlusDialogue,
  parseLocomoPlusTimeGapDays,
} from "#evals/memory/bench/loaders/locomoPlus";

interface ConversationOptions {
  readonly firstDate: string;
  readonly id: string;
  readonly secondDate: string;
  readonly speakerA: string;
  readonly speakerB: string;
}

const conversation = (options: ConversationOptions) => ({
  sample_id: options.id,
  conversation: {
    speaker_a: options.speakerA,
    speaker_b: options.speakerB,
    session_1_date_time: options.firstDate,
    session_1: [{ speaker: options.speakerA, dia_id: "D1:1", text: "Morning." }],
    session_2_date_time: options.secondDate,
    session_2: [{ speaker: options.speakerB, dia_id: "D2:1", text: "Evening." }],
  },
  qa: [
    { question: "Who said morning?", answer: options.speakerA, evidence: ["D1:1"], category: 4 },
  ],
});

const locomoJson = JSON.stringify([
  conversation({
    id: "conv-a",
    speakerA: "Caroline",
    speakerB: "Melanie",
    firstDate: "12:00 am on 1 May, 2023",
    secondDate: "12:00 am on 11 May, 2023",
  }),
  conversation({
    id: "conv-b",
    speakerA: "Ana",
    speakerB: "Beth",
    firstDate: "12:00 am on 1 July, 2023",
    secondDate: "12:00 am on 11 July, 2023",
  }),
]);

const locomoPlusJson = JSON.stringify([
  {
    relation_type: "causal",
    cue_dialogue: "A: I started a gluten free diet.\nB: That sounds like a big change.",
    trigger_query: "A: Where should we eat on Friday?",
    time_gap: "two weeks later",
    unused_field: "ignored",
  },
  {
    relation_type: "goal",
    cue_dialogue: "B: I want to run a marathon this year.",
    trigger_query: "A: What should we do this weekend?",
    time_gap: "three days later",
  },
]);

describe("parseLocomoPlusTimeGapDays", () => {
  it("reads number words, digits and each unit", () => {
    expect(Option.getOrThrow(parseLocomoPlusTimeGapDays("two weeks later"))).toBe(14);
    expect(Option.getOrThrow(parseLocomoPlusTimeGapDays("3 days later"))).toBe(3);
    expect(Option.getOrThrow(parseLocomoPlusTimeGapDays("One month later"))).toBe(30);
    expect(Option.getOrThrow(parseLocomoPlusTimeGapDays("about six weeks later"))).toBe(42);
    expect(Option.getOrThrow(parseLocomoPlusTimeGapDays("several months later"))).toBe(90);
    expect(Option.getOrThrow(parseLocomoPlusTimeGapDays("a year after"))).toBe(365);
    expect(
      Option.getOrThrow(parseLocomoPlusTimeGapDays("two months after the challenge ended")),
    ).toBe(60);
    expect(Option.isNone(parseLocomoPlusTimeGapDays("much later"))).toBe(true);
    expect(Option.isNone(parseLocomoPlusTimeGapDays("two weeks"))).toBe(true);
  });
});

describe("parseLocomoPlusDialogue", () => {
  it("keeps every prefixed line and rejects an unprefixed one", () => {
    expect(Option.getOrThrow(parseLocomoPlusDialogue("A: one\nB: two"))).toEqual([
      { speaker: "A", text: "one" },
      { speaker: "B", text: "two" },
    ]);
    expect(Option.isNone(parseLocomoPlusDialogue("A: one\nand two"))).toBe(true);
    expect(Option.isNone(parseLocomoPlusDialogue(""))).toBe(true);
  });
});

describe("decodeLocomoPlusCases", () => {
  it.effect("assigns conversations by item index modulo the conversation count", () =>
    Effect.gen(function* () {
      const cases = yield* decodeLocomoPlusCases({
        locomoPlusRaw: locomoPlusJson,
        locomoRaw: locomoJson,
      });

      expect(cases.map((item) => item.caseId)).toEqual(["locomo-plus-0", "locomo-plus-1"]);
      expect(cases[0]?.people.map((person) => person.name)).toEqual(["Caroline", "Melanie"]);
      expect(cases[1]?.people.map((person) => person.name)).toEqual(["Ana", "Beth"]);
      expect(cases.map((item) => item.baseCaseId)).toEqual(["locomo-conv-a", "locomo-conv-b"]);
      expect(cases.map((item) => item.addedSessionIds)).toEqual([["cue"], ["cue"]]);
    }),
  );

  it.effect("dates the cue at the session midpoint and the trigger one gap later", () =>
    Effect.gen(function* () {
      const cases = yield* decodeLocomoPlusCases({
        locomoPlusRaw: locomoPlusJson,
        locomoRaw: locomoJson,
      });
      const sessions = cases[0]?.sessions ?? [];

      expect(sessions.map((session) => session.id)).toEqual([
        "session-1",
        "cue",
        "session-2",
        "trigger",
      ]);
      expect(sessions[1]?.date.toISOString()).toBe("2023-05-06T00:00:00.000Z");
      expect(sessions[3]?.date.toISOString()).toBe("2023-05-20T00:00:00.000Z");
      expect(sessions[1]?.turns).toEqual([
        { id: "cue:1", speaker: "m1", text: "I started a gluten free diet." },
        { id: "cue:2", speaker: "m2", text: "That sounds like a big change." },
      ]);
      expect(sessions[3]?.turns).toEqual([
        { id: "trigger:1", speaker: "m1", text: "Where should we eat on Friday?" },
      ]);
    }),
  );

  it.effect("places a trigger that lands before the last session in date order", () =>
    Effect.gen(function* () {
      const cases = yield* decodeLocomoPlusCases({
        locomoPlusRaw: locomoPlusJson,
        locomoRaw: locomoJson,
      });
      const sessions = cases[1]?.sessions ?? [];

      expect(sessions.map((session) => session.id)).toEqual([
        "session-1",
        "cue",
        "trigger",
        "session-2",
      ]);
      expect(sessions[1]?.turns).toEqual([
        { id: "cue:1", speaker: "m2", text: "I want to run a marathon this year." },
      ]);
    }),
  );

  it.effect("turns the trigger into the cognitive question with the cue as evidence", () =>
    Effect.gen(function* () {
      const cases = yield* decodeLocomoPlusCases({
        locomoPlusRaw: locomoPlusJson,
        locomoRaw: locomoJson,
      });
      const [question] = cases[0]?.questions ?? [];

      expect(question).toEqual({
        id: "locomo-plus-0-q0",
        category: "cognitive",
        question: "Where should we eat on Friday?",
        questionDate: new Date("2023-05-20T00:00:00.000Z"),
        answers: [],
        rubric: null,
        evidence: { sessionIds: ["cue"], turnIds: ["cue:1", "cue:2"] },
        extra: { relationType: "causal", timeGap: "two weeks later" },
      });
    }),
  );

  it.effect("fails when a time gap cannot be read", () =>
    Effect.gen(function* () {
      const broken = JSON.stringify([
        {
          relation_type: "state",
          cue_dialogue: "A: hello",
          trigger_query: "B: hi",
          time_gap: "some time later",
        },
      ]);
      const result = yield* Effect.exit(
        decodeLocomoPlusCases({ locomoPlusRaw: broken, locomoRaw: locomoJson }),
      );

      expect(Exit.isFailure(result)).toBe(true);
    }),
  );
});
