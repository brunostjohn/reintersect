import type { CallAgendaItemWire, CallAgendaWire } from "@reintersect/effect/schema";
import type { AgendaMinuteOptions } from "./agenda";
import type { EchoGateReads } from "./echoReads";
import type { LiveTranscriptSegment } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { CALL_SUMMARY_SCHEMA_VERSION } from "@reintersect/calls";
import { PrismaService } from "@reintersect/database";
import { AnalyticsTestLayer, PosthogTest, RedisTestLayer } from "@reintersect/effect/test";
import { Effect, Layer, Option, TestClock } from "effect";
import { agendaMinute, applyCoverings } from "./agenda";
import { claimAgenda, readAgenda, readAgendaIndex, writeAgendaIndex } from "./agendaStore";
import { CallHeadlineModel } from "./headlineModel";

const NOW_MS = Date.parse("2026-09-24T10:05:00.000Z");
const BUILT_AT = new Date("2026-09-24T10:00:00.000Z");
const CALL_ID = "call_agenda_minute";

const item = (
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

const spoken = (seq: number, text: string): LiveTranscriptSegment => ({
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
});

const OWNER = item("question_last_0", "Who owns the billing migration?");
const VENDOR = item("promise_mem_vendor", "Book the vendor call.", {
  kind: "promise",
  sourceLabel: "Grace promised",
  memberId: "mem_grace",
});
const AGENDA: CallAgendaWire = { builtAt: BUILT_AT, items: [OWNER, VENDOR] };

const TALK = [spoken(4, "Okay so on billing, Grace owns the billing migration from now on.")];

const reads: EchoGateReads = {
  confirmEntities: () => Effect.succeed([]),
  retrieveMemories: () => Effect.dieMessage("unused"),
  searchPastCalls: () => Effect.dieMessage("unused"),
  openCommitmentsFor: () => Effect.dieMessage("unused"),
  newestProvenance: () => Effect.succeed(Option.none()),
  pastCallMinutes: () => Effect.dieMessage("unused"),
};

const options = (segments: ReadonlyArray<LiveTranscriptSegment>): AgendaMinuteOptions => ({
  call: {
    callId: CALL_ID,
    roomName: "room_1",
    organizationId: "org_1",
    teamId: "team_1",
    postId: "post_1",
    teamSlug: "all-hands",
    createdByMemberId: "mem_bruno",
    createdByUserId: "user_bruno",
  },
  nowMs: 300_000,
  segments,
  moments: [],
  headline: Option.none(),
  present: [],
  away: [],
  reads,
  confirmed: [],
  remembering: true,
});

interface WorldOptions {
  readonly kept?: boolean;
  readonly answer?: string;
  readonly prompts?: Array<string>;
  readonly openQuestions?: ReadonlyArray<{ text: string; cites: ReadonlyArray<string> }>;
}

const world = ({ kept = false, answer = "NONE", prompts = [], openQuestions = [] }: WorldOptions) =>
  Layer.mergeAll(
    RedisTestLayer,
    AnalyticsTestLayer,
    Layer.succeed(CallHeadlineModel, {
      generate: (prompt: string) => Effect.sync(() => prompts.push(prompt)).pipe(Effect.as(answer)),
    }),
    Layer.succeed(PrismaService, {
      call: {
        findUnique: () => Effect.succeed({ startedAt: BUILT_AT }),
        findFirst: () =>
          Effect.succeed(
            openQuestions.length === 0
              ? null
              : {
                  id: "last",
                  title: "Kickoff",
                  endedAt: new Date("2026-09-03T15:00:00.000Z"),
                  summary: {
                    schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
                    headline: "Billing moves in October",
                    overview: { text: "Billing moves.", cites: ["s0"] },
                    purposes: ["decide"],
                    counterpart: null,
                    nextSteps: [],
                    topics: [
                      {
                        title: "Billing move",
                        purpose: "decide",
                        items: openQuestions.map((question) => ({
                          _tag: "question",
                          ...question,
                          askedBy: null,
                          answer: null,
                        })),
                      },
                    ],
                  },
                  timeZone: "UTC",
                  transcriptVersion: 0,
                  summaryTranscriptVersion: 0,
                  createdBy: { timeZone: null },
                },
          ),
      },
      agentMemory: {
        findMany: (args: { readonly where: { readonly keptAt: unknown } }) =>
          Effect.succeed(
            kept && args.where.keptAt !== null
              ? [
                  {
                    id: "mem_vendor",
                    provenance: [{ quote: "I've booked the vendor call.", callSegmentSeq: 3 }],
                  },
                ]
              : [],
          ),
      },
      member: { findMany: () => Effect.succeed([]) },
      teamMessageBoardPost: { findUnique: () => Effect.succeed({ currentDecision: null }) },
    } as never),
  );

const capturedEvents = Effect.gen(function* () {
  const posthog = yield* PosthogTest;

  return (yield* posthog.getCapturedEvents).filter(({ event }) => event.startsWith("call_agenda_"));
});

describe("agendaMinute", () => {
  it.effect("builds the list once per call, right away, and captures it", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW_MS);

      const first = yield* agendaMinute(options([]));
      const second = yield* agendaMinute(options([]));
      const stored = yield* readAgenda(CALL_ID);
      const events = yield* capturedEvents;

      expect(Option.map(first, ({ items }) => items.map(({ id }) => id))).toStrictEqual(
        Option.some(["question_last_0"]),
      );
      expect(second).toStrictEqual(first);
      expect(stored).toStrictEqual(first);
      expect(yield* readAgendaIndex(CALL_ID)).toStrictEqual({ question_last_0: [] });
      expect(events).toHaveLength(1);
      expect(events[0]?.properties).toMatchObject({
        $insert_id: `agenda-built-${CALL_ID}`,
        call_id: CALL_ID,
        questions: 1,
        promises: 0,
        points: 0,
      });
    }).pipe(
      Effect.provide(
        world({ openQuestions: [{ text: "Who owns the billing migration?", cites: ["s2"] }] }),
      ),
    ),
  );

  it.effect("stores an empty list without publishing or capturing it", () =>
    Effect.gen(function* () {
      expect(yield* agendaMinute(options([]))).toStrictEqual(Option.none());
      expect(yield* agendaMinute(options([]))).toStrictEqual(Option.none());
      expect(Option.map(yield* readAgenda(CALL_ID), ({ items }) => items)).toStrictEqual(
        Option.some([]),
      );
      expect(yield* capturedEvents).toStrictEqual([]);
    }).pipe(Effect.provide(world({}))),
  );

  it.effect("ticks a kept promise and a grounded question, then clears the list", () => {
    const prompts: Array<string> = [];

    return Effect.gen(function* () {
      yield* TestClock.setTime(NOW_MS);
      yield* claimAgenda({ callId: CALL_ID, agenda: AGENDA });
      yield* writeAgendaIndex({ callId: CALL_ID, index: { [OWNER.id]: [] } });

      const ticked = yield* agendaMinute(options(TALK));
      const again = yield* agendaMinute(options(TALK));
      const events = yield* capturedEvents;
      const coveredAt = new Date(NOW_MS);

      expect(ticked).toStrictEqual(
        Option.some({
          builtAt: BUILT_AT,
          items: [
            { ...OWNER, coveredAt, coveredQuote: TALK[0]?.text, coveredSeq: 4 },
            {
              ...VENDOR,
              coveredAt,
              coveredQuote: "I've booked the vendor call.",
              coveredSeq: 3,
            },
          ],
        }),
      );
      expect(yield* readAgenda(CALL_ID)).toStrictEqual(ticked);
      expect(again).toStrictEqual(ticked);
      expect(prompts).toHaveLength(1);
      expect(prompts[0]).not.toContain(VENDOR.text);
      expect(events.map(({ event, properties }) => [event, properties])).toStrictEqual([
        [
          "call_agenda_item_covered",
          expect.objectContaining({
            $insert_id: `agenda-${CALL_ID}-${OWNER.id}`,
            kind: "question",
            via: "model",
          }),
        ],
        [
          "call_agenda_item_covered",
          expect.objectContaining({
            $insert_id: `agenda-${CALL_ID}-${VENDOR.id}`,
            kind: "promise",
            via: "kept",
          }),
        ],
        [
          "call_agenda_cleared",
          expect.objectContaining({ $insert_id: `agenda-cleared-${CALL_ID}`, item_count: 2 }),
        ],
      ]);
    }).pipe(
      Effect.provide(
        world({
          kept: true,
          prompts,
          answer: "COVERED i1 | Grace owns the billing migration",
        }),
      ),
    );
  });

  it.effect("republishes the stored list unchanged when nothing new is covered", () =>
    Effect.gen(function* () {
      yield* claimAgenda({ callId: CALL_ID, agenda: AGENDA });

      expect(yield* agendaMinute(options(TALK))).toStrictEqual(Option.some(AGENDA));
      expect(yield* readAgenda(CALL_ID)).toStrictEqual(Option.some(AGENDA));
      expect(yield* capturedEvents).toStrictEqual([]);
    }).pipe(Effect.provide(world({ answer: "COVERED i1 | something nobody said at all" }))),
  );

  it.effect("publishes a list stored by a minute that never got to publish it", () =>
    Effect.gen(function* () {
      yield* claimAgenda({ callId: CALL_ID, agenda: AGENDA });

      expect(yield* agendaMinute(options([]))).toStrictEqual(Option.some(AGENDA));
      expect(yield* agendaMinute(options([]))).toStrictEqual(Option.some(AGENDA));
      expect(yield* capturedEvents).toStrictEqual([]);
    }).pipe(Effect.provide(world({}))),
  );

  it.effect("answers nothing when the minute fails", () =>
    Effect.gen(function* () {
      expect(yield* agendaMinute(options(TALK))).toStrictEqual(Option.none());
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          RedisTestLayer,
          AnalyticsTestLayer,
          Layer.succeed(CallHeadlineModel, { generate: () => Effect.succeed("NONE") }),
          Layer.succeed(PrismaService, {
            call: { findUnique: () => Effect.dieMessage("database down") },
          } as never),
        ),
      ),
    ),
  );
});

describe("applyCoverings", () => {
  it("never un-ticks or rewrites an item that is already covered", () => {
    const coveredAt = new Date("2026-09-24T10:01:00.000Z");
    const done = { ...OWNER, coveredAt, coveredQuote: "Grace owns it.", coveredSeq: 2 };
    const applied = applyCoverings({
      agenda: { builtAt: BUILT_AT, items: [done, VENDOR] },
      coverings: [
        { itemId: OWNER.id, seq: 9, quote: "Someone else owns it now.", via: "model" },
        { itemId: VENDOR.id, seq: -1, quote: "", via: "kept" },
      ],
      coveredAt: new Date(NOW_MS),
    });

    expect(applied).toStrictEqual([
      { item: done, via: Option.none() },
      {
        item: { ...VENDOR, coveredAt: new Date(NOW_MS), coveredQuote: null, coveredSeq: null },
        via: Option.some("kept"),
      },
    ]);
  });
});
