import type {
  GroundedMinuteItem,
  LiveTranscriptSegment,
  MinutePass,
  OnLiveMinuteOptions,
} from "./types";
import { describe, expect, it } from "@effect/vitest";
import { callLiveRequestThrottleKey } from "@reintersect/effect/calls";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { AnalyticsTestLayer, PosthogTest, RedisTestLayer } from "@reintersect/effect/test";
import { Effect, Layer, Option } from "effect";
import { listEchoes } from "./echoStore";
import { newestAsk, requestEcho, requestMinute } from "./requests";

const CALL: OnLiveMinuteOptions["call"] = {
  callId: "call_request_1",
  roomName: "call_call_request_1",
  organizationId: "org_1",
  teamId: "team_1",
  postId: "post_1",
  teamSlug: "all-hands",
  createdByMemberId: "mem_bruno",
  createdByUserId: "user_bruno",
};

const line = (seq: number, text: string): LiveTranscriptSegment => ({
  id: `segment_${seq}`,
  seq,
  participantIdentity: "guest:participant_greta",
  name: "Greta Guest",
  startMs: seq * 10_000,
  endMs: seq * 10_000 + 2000,
  text,
  final: true,
  participantId: "participant_greta",
  listenSessionId: "session_1",
  trackSid: "TR_greta",
  transcriptVersion: 1,
});

const ask = (seq: number, text: string): GroundedMinuteItem => ({
  id: `${CALL.callId}_ask_${seq}`,
  kind: "ask",
  text,
  quote: `Can we get this sorted? (${seq})`,
  seq,
  atMs: seq * 10_000,
  transcriptVersion: 1,
  speakerParticipantId: "participant_greta",
  ownerParticipantId: Option.none(),
  addresseeMemberId: Option.none(),
  addresseePersonId: Option.none(),
  addresseeParticipantId: Option.none(),
});

const passWith = (items: ReadonlyArray<GroundedMinuteItem>): Option.Option<MinutePass> =>
  Option.some({ headline: Option.none(), topics: [], items, covered: [] });

const Q2_LINE = line(7, "Can we get the Q2 numbers before we decide?");

const SEGMENTS = [
  line(5, "We're choosing between the two pricing plans."),
  Q2_LINE,
  line(9, "Can we get the Q2 usage numbers again?"),
  line(10, "Can someone pull up the churn report?"),
];

const Q2 = ask(7, "Get the Q2 numbers");

const minute = (pass: Option.Option<MinutePass>): OnLiveMinuteOptions => ({
  call: CALL,
  nowMs: 120_000,
  segments: SEGMENTS,
  moments: [],
  headline: Option.none(),
  pass,
  present: [],
  away: [],
});

const run = (pass: Option.Option<MinutePass>) =>
  Effect.gen(function* () {
    const appending = yield* Effect.makeSemaphore(1);

    return yield* requestMinute({ ...minute(pass), appending });
  });

const TestLayer = Layer.mergeAll(RedisTestLayer, AnalyticsTestLayer);

describe("newestAsk", () => {
  it("takes the newest ask whose line is in the window", () => {
    const churn = ask(10, "Pull up the churn report");
    const outside = ask(12, "Book the vendor call");

    expect(
      Option.map(
        newestAsk({ items: [churn, Q2, outside], segments: SEGMENTS, echoes: [] }),
        ({ item }) => item,
      ),
    ).toStrictEqual(Option.some(churn));
  });

  it("never offers an ask the room put to someone outside the workspace", () => {
    const churn = ask(9, "Pull up the churn report");
    const forSam = {
      ...ask(10, "Send the security questionnaire"),
      addresseePersonId: Option.some("person_sam"),
    };

    expect(
      Option.map(
        newestAsk({ items: [churn, forSam], segments: SEGMENTS, echoes: [] }),
        ({ item }) => item,
      ),
    ).toStrictEqual(Option.some(churn));
  });

  it("skips an ask already echoed or asking again for a task the call offered", () => {
    const offered = requestEcho({ call: CALL, item: Q2, line: Q2_LINE, observedAt: new Date(0) });

    expect(
      newestAsk({
        items: [Q2, ask(9, "get the Q2 numbers.")],
        segments: SEGMENTS,
        echoes: [offered],
      }),
    ).toStrictEqual(Option.none());
  });
});

describe("requestEcho", () => {
  it("offers the ask with a Do it action under the item's id and cites who asked", () => {
    const observedAt = new Date("2026-09-27T10:01:40.000Z");
    const echo = requestEcho({ call: CALL, item: Q2, line: Q2_LINE, observedAt });

    expect(echo).toMatchObject({
      id: "call_request_1_ask_7",
      kind: "request",
      text: "Get the Q2 numbers",
      quote: Q2.quote,
      observedAt,
      sourceLabel: "Greta asked",
      memberId: null,
      action: "doIt",
      atMs: 70_000,
    });
    expect(echo.permalink).toContain("/conversation/post_1/call/call_request_1/summary?segment=7");
  });
});

describe("requestMinute", () => {
  it.effect("shows one Do it echo for the newest ask the pass heard", () =>
    Effect.gen(function* () {
      const echo = yield* run(passWith([Q2]));
      const shown = yield* PosthogTest.pipe(
        Effect.flatMap((posthog) => posthog.getCapturedEvents),
        Effect.map((events) => events.filter(({ event }) => event === "call_echo_shown")),
      );

      expect(Option.map(echo, ({ id, text, action }) => [id, text, action])).toStrictEqual(
        Option.some(["call_request_1_ask_7", "Get the Q2 numbers", "doIt"]),
      );
      expect((yield* listEchoes(CALL.callId)).map(({ kind }) => kind)).toStrictEqual(["request"]);
      expect(shown.map(({ properties }) => properties?.kind)).toStrictEqual(["request"]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("shows nothing and holds no throttle without a pass or an ask", () =>
    Effect.gen(function* () {
      const redis = yield* RedisClientService;

      const quiet = yield* run(Option.none());
      const promised = yield* run(
        passWith([{ ...Q2, id: "call_request_1_action_7", kind: "action" }]),
      );

      expect([quiet, promised]).toStrictEqual([Option.none(), Option.none()]);
      expect(yield* redis.has(callLiveRequestThrottleKey(CALL.callId))).toBeFalsy();
      expect(yield* listEchoes(CALL.callId)).toStrictEqual([]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("holds back inside the throttle window", () =>
    Effect.gen(function* () {
      const redis = yield* RedisClientService;

      yield* redis.set(callLiveRequestThrottleKey(CALL.callId), "1");

      expect(yield* run(passWith([Q2]))).toStrictEqual(Option.none());
      expect(yield* listEchoes(CALL.callId)).toStrictEqual([]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("never offers the same ask twice", () =>
    Effect.gen(function* () {
      const redis = yield* RedisClientService;

      yield* run(passWith([Q2]));
      yield* redis.delete(callLiveRequestThrottleKey(CALL.callId));

      expect(yield* run(passWith([Q2]))).toStrictEqual(Option.none());
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("never offers a task the call already offered, whichever line asked for it", () =>
    Effect.gen(function* () {
      const redis = yield* RedisClientService;

      yield* run(passWith([ask(7, "Get the Q2 usage numbers")]));
      yield* redis.delete(callLiveRequestThrottleKey(CALL.callId));

      const again = yield* run(passWith([ask(9, "get the Q2 usage numbers.")]));
      const other = yield* run(
        passWith([ask(9, "get the Q2 usage numbers."), ask(10, "Pull up the churn report")]),
      );

      expect(again).toStrictEqual(Option.none());
      expect(Option.map(other, ({ text }) => text)).toStrictEqual(
        Option.some("Pull up the churn report"),
      );
      expect((yield* listEchoes(CALL.callId)).map(({ text }) => text)).toStrictEqual([
        "Get the Q2 usage numbers",
        "Pull up the churn report",
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );
});
