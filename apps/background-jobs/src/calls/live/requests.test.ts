import type { CallMoment, LiveTranscriptSegment, OnLiveMinuteOptions } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { callLiveRequestChecksKey, callLiveRequestThrottleKey } from "@reintersect/effect/calls";
import { RedisClientService } from "@reintersect/effect/services";
import { AnalyticsTestLayer, PosthogTest, RedisTestLayer } from "@reintersect/effect/test";
import { Effect, Layer, Option, Ref } from "effect";
import { listEchoes } from "./echoStore";
import { CallHeadlineModel } from "./headlineModel";
import { latestRequest, requestContext, requestEcho, requestMinute } from "./requests";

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

const REQUEST: CallMoment = {
  id: "segment_7_request",
  kind: "request",
  atMs: 100_000,
  seq: 7,
  participantIdentity: "guest:participant_greta",
  name: "Greta Guest",
  text: "Can we get the Q2 numbers before we decide?",
  mentionedMemberId: null,
};

const line = (seq: number, endMs: number, text: string): LiveTranscriptSegment => ({
  id: `segment_${seq}`,
  seq,
  participantIdentity: "member:mem_bruno",
  name: "Bruno",
  startMs: endMs - 2000,
  endMs,
  text,
  final: true,
  participantId: "participant_bruno",
  listenSessionId: "session_1",
  trackSid: "TR_bruno",
  transcriptVersion: 1,
});

const MINUTE: OnLiveMinuteOptions = {
  call: CALL,
  nowMs: 120_000,
  segments: [
    line(5, 30_000, "Way earlier small talk."),
    line(6, 90_000, "We're choosing between the two pricing plans."),
    line(7, 102_000, REQUEST.text),
  ],
  moments: [REQUEST],
  headline: Option.none(),
  present: [],
  away: [],
};

const modelReplying = (reply: string, prompts: Ref.Ref<ReadonlyArray<string>>) =>
  Layer.succeed(CallHeadlineModel, {
    generate: (prompt) => Ref.update(prompts, (sent) => [...sent, prompt]).pipe(Effect.as(reply)),
  });

const run = (reply: string, moment = REQUEST) =>
  Effect.gen(function* () {
    const prompts = yield* Ref.make<ReadonlyArray<string>>([]);
    const appending = yield* Effect.makeSemaphore(1);

    const echo = yield* requestMinute({ ...MINUTE, moments: [moment], appending }).pipe(
      Effect.provide(modelReplying(reply, prompts)),
    );

    return { echo, prompts: yield* Ref.get(prompts) };
  });

const TestLayer = Layer.mergeAll(RedisTestLayer, AnalyticsTestLayer);

describe("latestRequest", () => {
  it("takes the newest request of the last minute", () => {
    const older = { ...REQUEST, id: "segment_2_request", atMs: 50_000 };
    const newer = { ...REQUEST, id: "segment_8_request", atMs: 110_000 };

    expect(latestRequest({ moments: [older, REQUEST, newer], nowMs: 120_000 })).toStrictEqual(
      Option.some(newer),
    );
    expect(latestRequest({ moments: [older], nowMs: 120_000 })).toStrictEqual(Option.none());
  });
});

describe("requestContext", () => {
  it("hands the model the minute around the request without the request itself", () => {
    expect(requestContext({ moment: REQUEST, segments: MINUTE.segments })).toStrictEqual([
      "We're choosing between the two pricing plans.",
    ]);
  });
});

describe("requestEcho", () => {
  it("offers the task with a Do it action and cites who asked", () => {
    const observedAt = new Date("2026-09-27T10:01:40.000Z");

    expect(
      requestEcho({ call: CALL, moment: REQUEST, observedAt, task: "Get the Q2 numbers" }),
    ).toMatchObject({
      id: "call_request_1_request_segment_7_request",
      kind: "request",
      text: "Get the Q2 numbers",
      quote: REQUEST.text,
      observedAt,
      sourceLabel: "Greta asked",
      memberId: null,
      action: "doIt",
      atMs: 100_000,
    });
    expect(
      requestEcho({ call: CALL, moment: REQUEST, observedAt, task: "Get the Q2 numbers" })
        .permalink,
    ).toContain("/conversation/post_1/call/call_request_1/summary?segment=7");
  });
});

describe("requestMinute", () => {
  it.effect("shows one Do it echo for a request the model turns into a task", () =>
    Effect.gen(function* () {
      const { echo, prompts } = yield* run("TASK: Get the Q2 numbers");
      const shown = yield* PosthogTest.pipe(
        Effect.flatMap((posthog) => posthog.getCapturedEvents),
        Effect.map((events) => events.filter(({ event }) => event === "call_echo_shown")),
      );

      expect(Option.map(echo, ({ text, action }) => [text, action])).toStrictEqual(
        Option.some(["Get the Q2 numbers", "doIt"]),
      );
      expect(prompts).toHaveLength(1);
      expect(prompts[0]).toContain(`Request: ${REQUEST.text}`);
      expect((yield* listEchoes(CALL.callId)).map(({ kind }) => kind)).toStrictEqual(["request"]);
      expect(shown.map(({ properties }) => properties?.kind)).toStrictEqual(["request"]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("shows nothing when the model finds no task and holds no throttle", () =>
    Effect.gen(function* () {
      const redis = yield* RedisClientService;

      const { echo } = yield* run("NO_TASK");

      expect(echo).toStrictEqual(Option.none());
      expect(yield* redis.has(callLiveRequestThrottleKey(CALL.callId))).toBeFalsy();
      expect(yield* listEchoes(CALL.callId)).toStrictEqual([]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("asks no model inside the throttle window or once the call's budget is spent", () =>
    Effect.gen(function* () {
      const redis = yield* RedisClientService;

      yield* redis.set(callLiveRequestThrottleKey(CALL.callId), "1");

      const throttled = yield* run("TASK: Get the Q2 numbers");

      yield* redis.delete(callLiveRequestThrottleKey(CALL.callId));
      yield* redis.set(callLiveRequestChecksKey(CALL.callId), "20");

      const spent = yield* run("TASK: Get the Q2 numbers");

      expect(throttled).toStrictEqual({ echo: Option.none(), prompts: [] });
      expect(spent).toStrictEqual({ echo: Option.none(), prompts: [] });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("never offers the same request twice", () =>
    Effect.gen(function* () {
      const redis = yield* RedisClientService;

      yield* run("TASK: Get the Q2 numbers");
      yield* redis.delete(callLiveRequestThrottleKey(CALL.callId));

      const again = yield* run("TASK: Get the Q2 numbers");

      expect(again).toStrictEqual({ echo: Option.none(), prompts: [] });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("never offers a task the call already offered, whichever line asked for it", () =>
    Effect.gen(function* () {
      const redis = yield* RedisClientService;
      const repeated = { ...REQUEST, id: "segment_9_request", seq: 9, atMs: 110_000 };
      const churn = {
        ...REQUEST,
        id: "segment_10_request",
        seq: 10,
        atMs: 115_000,
        text: "Can someone pull up the churn report?",
      };

      yield* run("TASK: Get the Q2 usage numbers");
      yield* redis.delete(callLiveRequestThrottleKey(CALL.callId));

      const again = yield* run("TASK: get the Q2 usage numbers.", repeated);
      const other = yield* run("TASK: Pull up the churn report", churn);

      expect(again.echo).toStrictEqual(Option.none());
      expect(again.prompts).toHaveLength(1);
      expect(Option.map(other.echo, ({ text }) => text)).toStrictEqual(
        Option.some("Pull up the churn report"),
      );
      expect((yield* listEchoes(CALL.callId)).map(({ text }) => text)).toStrictEqual([
        "Get the Q2 usage numbers",
        "Pull up the churn report",
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("counts every model call against the call's budget", () =>
    Effect.gen(function* () {
      const redis = yield* RedisClientService;

      yield* run("NO_TASK");
      yield* run("NO_TASK");

      expect(yield* redis.get(callLiveRequestChecksKey(CALL.callId))).toBe("2");
    }).pipe(Effect.provide(TestLayer)),
  );
});
