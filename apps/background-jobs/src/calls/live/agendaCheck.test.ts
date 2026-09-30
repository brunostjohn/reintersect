import type { CallAgendaItemWire } from "@reintersect/effect/schema";
import type { LiveTranscriptSegment } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { RedisTestLayer } from "@reintersect/effect/test";
import { Effect, HashMap, Layer, Option } from "effect";
import {
  AGENDA_CANDIDATE_LIMIT,
  agendaCandidates,
  checkAgenda,
  groundQuote,
  groundTicks,
  parseAgendaCheck,
} from "./agendaCheck";
import { AGENDA_CHECK_BUDGET, spendAgendaCheck } from "./agendaStore";
import { CallHeadlineModel } from "./headlineModel";

const CALL_ID = "call_agenda_check";

const agendaItem = (
  id: string,
  text: string,
  overrides: Partial<CallAgendaItemWire> = {},
): CallAgendaItemWire => ({
  id,
  kind: "question",
  text,
  sourceLabel: "Last call · Sep 3",
  permalink: null,
  memberId: null,
  coveredAt: null,
  coveredQuote: null,
  coveredSeq: null,
  ...overrides,
});

const spoken = (
  seq: number,
  text: string,
  overrides: Partial<LiveTranscriptSegment> = {},
): LiveTranscriptSegment => ({
  id: `segment_${seq}`,
  seq,
  participantIdentity: "member:mem_bruno",
  name: "Bruno",
  startMs: seq * 5000,
  endMs: seq * 5000 + 4000,
  text,
  final: true,
  participantId: "participant_bruno",
  listenSessionId: "listen_session_1",
  trackSid: "TR_bruno",
  transcriptVersion: 0,
  ...overrides,
});

const OWNER = agendaItem("question_last_0", "Who owns the billing migration?");
const LEGAL = agendaItem("question_last_1", "Do we need legal review for the contract?");
const PRICING = agendaItem("point_decision_q1", "Which tier gets the annual discount?", {
  kind: "point",
});

const FINALS = [
  spoken(1, "Okay so on billing, Grace owns the billing migration from now on."),
  spoken(2, "Great, and legal already reviewed the contract last week.", { name: "Grace" }),
];

describe("agendaCandidates", () => {
  it("keeps open questions and points that share a confirmed entity or enough words", () => {
    expect(
      agendaCandidates({
        items: [
          OWNER,
          LEGAL,
          PRICING,
          agendaItem("promise_mem_1", "Book the billing vendor call", { kind: "promise" }),
          agendaItem("question_last_2", "Who owns billing?", { coveredAt: new Date(0) }),
        ],
        index: { [PRICING.id]: ["Annual plan"], [LEGAL.id]: ["Legal"] },
        confirmed: ["Legal"],
        finals: FINALS,
      }),
    ).toStrictEqual([LEGAL, OWNER]);
  });

  it("offers at most three candidates, strongest first", () => {
    const items = [
      agendaItem("a", "billing migration owner"),
      agendaItem("b", "billing migration"),
      agendaItem("c", "Grace owns the billing migration"),
      agendaItem("d", "the billing migration from now"),
    ];

    expect(agendaCandidates({ items, index: {}, confirmed: [], finals: FINALS })).toHaveLength(
      AGENDA_CANDIDATE_LIMIT,
    );
  });

  it("offers nothing when the room talked about something else", () => {
    expect(
      agendaCandidates({
        items: [PRICING],
        index: { [PRICING.id]: ["Annual plan"] },
        confirmed: ["Legal"],
        finals: FINALS,
      }),
    ).toStrictEqual([]);
  });
});

describe("parseAgendaCheck", () => {
  it("reads covered lines and ignores everything else", () => {
    expect(
      parseAgendaCheck(
        "COVERED i1 | Grace owns the billing migration\nsomething else\ncovered I2 |legal already reviewed",
      ),
    ).toStrictEqual([
      { handle: "i1", quote: "Grace owns the billing migration" },
      { handle: "I2", quote: "legal already reviewed" },
    ]);
    expect(parseAgendaCheck("NONE")).toStrictEqual([]);
  });
});

describe("groundQuote", () => {
  it("finds the final that holds the quote word for word, loosely normalized", () => {
    expect(
      groundQuote({ quote: "“Grace   OWNS the billing migration.”", finals: FINALS }),
    ).toStrictEqual(Option.some(FINALS[0]));
  });

  it("refuses paraphrases, quotes joined across lines and quotes too short to mean anything", () => {
    expect(groundQuote({ quote: "Grace is the migration owner", finals: FINALS })).toStrictEqual(
      Option.none(),
    );
    expect(groundQuote({ quote: "from now on. Great, and legal", finals: FINALS })).toStrictEqual(
      Option.none(),
    );
    expect(groundQuote({ quote: "billing migration", finals: FINALS })).toStrictEqual(
      Option.none(),
    );
  });
});

describe("groundTicks", () => {
  const handles = HashMap.make(["i1", OWNER.id], ["i2", LEGAL.id]);

  it("ticks grounded items once with the final's seq and clipped text", () => {
    const long = spoken(3, `Grace owns the billing migration ${"and more ".repeat(40)}`);

    expect(
      groundTicks({
        answer: [
          "COVERED i1 | Grace owns the billing migration",
          "COVERED i1 | Grace owns the billing migration",
          "COVERED i2 | legal already reviewed the contract",
        ].join("\n"),
        handles,
        finals: [long, ...FINALS],
      }),
    ).toStrictEqual([
      { itemId: OWNER.id, seq: 3, quote: long.text.trim().slice(0, 240) },
      { itemId: LEGAL.id, seq: 2, quote: FINALS[1]?.text },
    ]);
  });

  it("drops unknown ids and ungrounded quotes", () => {
    expect(
      groundTicks({
        answer: [
          "COVERED i9 | Grace owns the billing migration",
          "COVERED question_last_0 | Grace owns the billing migration",
          "COVERED i2 | legal said the contract is fine",
        ].join("\n"),
        handles,
        finals: FINALS,
      }),
    ).toStrictEqual([]);
  });
});

const modelLayer = (answer: Effect.Effect<string>, prompts: Array<string>) =>
  Layer.succeed(CallHeadlineModel, {
    generate: (prompt: string) =>
      Effect.sync(() => prompts.push(prompt)).pipe(Effect.zipRight(answer)),
  });

const checkOptions = {
  callId: CALL_ID,
  items: [OWNER, LEGAL, PRICING],
  index: {},
  confirmed: [],
  segments: FINALS,
};

describe("checkAgenda", () => {
  it.effect("asks the model about the candidates by short id and keeps its grounded ticks", () => {
    const prompts: Array<string> = [];

    return Effect.gen(function* () {
      const ticks = yield* checkAgenda(checkOptions);

      expect(ticks).toStrictEqual([{ itemId: OWNER.id, seq: 1, quote: FINALS[0]?.text }]);
      expect(prompts).toHaveLength(1);
      expect(prompts[0]).toContain("- i1: Who owns the billing migration?");
      expect(prompts[0]).toContain("- Grace: Great, and legal already reviewed");
      expect(prompts[0]).not.toContain(OWNER.id);
    }).pipe(
      Effect.provide(
        Layer.merge(
          RedisTestLayer,
          modelLayer(Effect.succeed("COVERED i1 | Grace owns the billing migration"), prompts),
        ),
      ),
    );
  });

  it.effect("never calls the model for a quiet minute, interim words or no candidates", () => {
    const prompts: Array<string> = [];

    return Effect.gen(function* () {
      const quiet = yield* checkAgenda({ ...checkOptions, segments: [spoken(1, "Yes, okay.")] });
      const interim = yield* checkAgenda({
        ...checkOptions,
        segments: Array.from(FINALS, (segment) => ({ ...segment, final: false })),
      });
      const unrelated = yield* checkAgenda({ ...checkOptions, items: [PRICING] });

      expect([quiet, interim, unrelated]).toStrictEqual([[], [], []]);
      expect(prompts).toStrictEqual([]);
    }).pipe(Effect.provide(Layer.merge(RedisTestLayer, modelLayer(Effect.succeed(""), prompts))));
  });

  it.effect("stops asking once the call's budget is spent", () => {
    const prompts: Array<string> = [];

    return Effect.gen(function* () {
      yield* Effect.repeatN(spendAgendaCheck(CALL_ID), AGENDA_CHECK_BUDGET - 1);

      const ticks = yield* checkAgenda(checkOptions);

      expect(ticks).toStrictEqual([]);
      expect(prompts).toStrictEqual([]);
    }).pipe(
      Effect.provide(
        Layer.merge(
          RedisTestLayer,
          modelLayer(Effect.succeed("COVERED i1 | Grace owns the billing migration"), prompts),
        ),
      ),
    );
  });

  it.effect("ticks nothing when the model fails", () =>
    Effect.gen(function* () {
      expect(yield* checkAgenda(checkOptions)).toStrictEqual([]);
    }).pipe(Effect.provide(Layer.merge(RedisTestLayer, modelLayer(Effect.dieMessage("down"), [])))),
  );
});
