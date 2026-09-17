import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit, Option } from "effect";
import { decodeLocomoCases, parseLocomoSessionDate } from "#evals/memory/bench/loaders/locomo";

const sample = {
  sample_id: "conv-1",
  conversation: {
    speaker_a: "Caroline",
    speaker_b: "Melanie",
    session_2_date_time: "9:30 am on 12 June, 2023",
    session_2: [{ speaker: "Caroline", dia_id: "D2:1", text: "The dog is called Rex." }],
    session_1_date_time: "1:56 pm on 8 May, 2023",
    session_1: [
      { speaker: "Caroline", dia_id: "D1:1", text: "I adopted a dog." },
      {
        speaker: "Melanie",
        dia_id: "D1:2",
        text: "Look at this",
        img_url: ["https://example.test/dog.png"],
        blip_caption: "a small brown dog",
      },
    ],
  },
  qa: [
    { question: "Who adopted a dog?", answer: "Caroline", evidence: ["D1:1"], category: 4 },
    {
      question: "What does Caroline enjoy?",
      answer: "hiking; painting; cooking",
      evidence: ["D1:1", "D2:1", "D1:2"],
      category: 3,
    },
    { question: "Which names came up?", answer: "Rex; Buddy", evidence: ["D2:1"], category: 1 },
    {
      question: "Where does Caroline work?",
      adversarial_answer: "No information available in the conversation.",
      category: 5,
    },
  ],
  observation: { session_1: ["ignored"] },
  session_summary: { session_1: "ignored" },
  event_summary: { events_session_1: "ignored" },
};

const locomoJson = JSON.stringify([sample]);

describe("parseLocomoSessionDate", () => {
  it("reads the afternoon, midnight and noon forms", () => {
    expect(Option.getOrThrow(parseLocomoSessionDate("1:56 pm on 8 May, 2023")).toISOString()).toBe(
      "2023-05-08T13:56:00.000Z",
    );
    expect(
      Option.getOrThrow(parseLocomoSessionDate("12:15 am on 1 January, 2024")).toISOString(),
    ).toBe("2024-01-01T00:15:00.000Z");
    expect(
      Option.getOrThrow(parseLocomoSessionDate("12:05 pm on 30 September, 2023")).toISOString(),
    ).toBe("2023-09-30T12:05:00.000Z");
  });

  it("rejects an unknown month and a different shape", () => {
    expect(Option.isNone(parseLocomoSessionDate("1:56 pm on 8 Maybe, 2023"))).toBe(true);
    expect(Option.isNone(parseLocomoSessionDate("2023-05-08 13:56"))).toBe(true);
  });
});

describe("decodeLocomoCases", () => {
  it.effect("builds one case per conversation with both speakers as people", () =>
    Effect.gen(function* () {
      const [benchmarkCase] = yield* decodeLocomoCases(locomoJson);

      expect(benchmarkCase?.benchmark).toBe("locomo");
      expect(benchmarkCase?.caseId).toBe("locomo-conv-1");
      expect(benchmarkCase?.people).toEqual([
        { handle: "m1", name: "Caroline", role: "person" },
        { handle: "m2", name: "Melanie", role: "person" },
      ]);
      expect(benchmarkCase?.baseCaseId).toBeNull();
      expect(benchmarkCase?.addedSessionIds).toEqual([]);
    }),
  );

  it.effect("orders sessions by session number and renders shared images", () =>
    Effect.gen(function* () {
      const [benchmarkCase] = yield* decodeLocomoCases(locomoJson);

      expect(benchmarkCase?.sessions.map((session) => session.id)).toEqual([
        "session-1",
        "session-2",
      ]);
      expect(benchmarkCase?.sessions[0]?.date.toISOString()).toBe("2023-05-08T13:56:00.000Z");
      expect(benchmarkCase?.sessions[1]?.date.toISOString()).toBe("2023-06-12T09:30:00.000Z");
      expect(benchmarkCase?.sessions[0]?.turns).toEqual([
        { id: "D1:1", speaker: "m1", text: "I adopted a dog." },
        {
          id: "D1:2",
          speaker: "m2",
          text: "Look at this (shared an image: a small brown dog)",
        },
      ]);
    }),
  );

  it.effect("names categories, splits open-domain answers and keeps multi-hop answers whole", () =>
    Effect.gen(function* () {
      const [benchmarkCase] = yield* decodeLocomoCases(locomoJson);
      const questions = benchmarkCase?.questions ?? [];

      expect(questions.map((question) => question.category)).toEqual([
        "single-hop",
        "open-domain",
        "multi-hop",
        "adversarial",
      ]);
      expect(questions.map((question) => question.answers)).toEqual([
        ["Caroline"],
        ["hiking"],
        ["Rex; Buddy"],
        ["No information available in the conversation."],
      ]);
      expect(questions[0]?.id).toBe("locomo-conv-1-q0");
      expect(questions[0]?.extra).toEqual({ categoryId: 4 });
      expect(questions.every((question) => question.questionDate === null)).toBe(true);
      expect(questions.every((question) => question.rubric === null)).toBe(true);
    }),
  );

  it.effect("derives evidence session ids from the dia ids", () =>
    Effect.gen(function* () {
      const [benchmarkCase] = yield* decodeLocomoCases(locomoJson);
      const questions = benchmarkCase?.questions ?? [];

      expect(questions[1]?.evidence).toEqual({
        sessionIds: ["session-1", "session-2"],
        turnIds: ["D1:1", "D2:1", "D1:2"],
      });
      expect(questions[3]?.evidence).toEqual({ sessionIds: [], turnIds: [] });
    }),
  );

  it.effect("fails when a session date cannot be parsed", () =>
    Effect.gen(function* () {
      const broken = JSON.stringify([
        {
          ...sample,
          conversation: { ...sample.conversation, session_1_date_time: "8 May 2023" },
        },
      ]);

      expect(Exit.isFailure(yield* Effect.exit(decodeLocomoCases(broken)))).toBe(true);
    }),
  );
});
