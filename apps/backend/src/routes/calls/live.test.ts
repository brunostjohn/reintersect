import type {
  CallAgendaWire,
  CallDoItWire,
  CallEchoWire,
  CallMomentWire,
} from "@reintersect/effect/schema";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_TEAM_ID } from "@reintersect/database";
import {
  appendDoIt,
  callLiveAgendaKey,
  callLiveDoItsKey,
  callLiveEchoesKey,
  callLiveHeadlineKey,
  callLiveMomentsKey,
  callLiveStateKey,
} from "@reintersect/effect/calls";
import { RedisClientService } from "@reintersect/effect/services";
import { Effect } from "effect";
import { vi } from "vitest";
import { CallRoutesTestLayer, CallsConfigProvider, FABIA_AUTH, seedCall } from "./callTestFixtures";
import { callLiveFor } from "./live";

const state = vi.hoisted(() => ({ liveEnabled: true }));

vi.mock("#callsLiveFlag", async () => {
  const effect = await import("effect");

  return { callsLiveEnabled: () => effect.Effect.sync(() => state.liveEnabled) };
});

const provide = <A, E, R>(self: Effect.Effect<A, E, R>) =>
  self.pipe(Effect.withConfigProvider(CallsConfigProvider), Effect.provide(CallRoutesTestLayer));

const ECHO: CallEchoWire = {
  id: "call_1_decision_mem_1",
  kind: "decision",
  text: "Billing moves to the platform circle in October.",
  quote: "Let's move billing over in October.",
  permalink: null,
  observedAt: new Date("2026-09-03T15:02:00.000Z"),
  sourceLabel: "Call · Kickoff · 1:05",
  memberId: null,
  action: null,
  atMs: null,
};

const MOMENT: CallMomentWire = {
  id: "segment-4_agreement",
  kind: "agreement",
  atMs: 64_000,
  seq: 4,
  participantIdentity: "member:member-1",
  name: "Fabia",
  text: "So we agree, pricing ships Friday.",
  mentionedMemberId: null,
};

const HEADLINE = { text: "on the pricing page now", atMs: 60_000 };

const AGENDA: CallAgendaWire = {
  builtAt: new Date("2026-09-03T15:00:10.000Z"),
  items: [
    {
      id: "question_call_0_0",
      kind: "question",
      text: "Who owns the migration runbook?",
      sourceLabel: "Last call · Sep 3",
      permalink: null,
      memberId: null,
      coveredAt: null,
      coveredQuote: null,
      coveredSeq: null,
    },
  ],
};

const DO_IT: CallDoItWire = {
  echoId: "call_1_request_4",
  memberId: "member-1",
  name: "Fabia",
  conversationId: "conversation-1",
  task: "Get the Q2 numbers",
  state: "running",
  summary: null,
  startedAt: new Date("2026-09-03T15:03:00.000Z"),
  finishedAt: null,
};

const SILENT = {
  listener: "down",
  echoes: [],
  headline: null,
  moments: [],
  agenda: null,
  doIts: [],
  offRecordSince: null,
};

const seedLiveState = Effect.fn("test.seedLiveState")(function* (callId: string) {
  const redis = yield* RedisClientService;

  yield* redis.set(callLiveStateKey(callId), { state: "listening" });
  yield* redis.set(callLiveEchoesKey(callId), [
    { ...ECHO, observedAt: ECHO.observedAt.toISOString() },
  ]);
  yield* redis.set(callLiveHeadlineKey(callId), HEADLINE);
  yield* redis.set(callLiveMomentsKey(callId), [MOMENT]);
  yield* redis.set(callLiveAgendaKey(callId), {
    ...AGENDA,
    builtAt: AGENDA.builtAt.toISOString(),
  });
  yield* appendDoIt({ callId, doIt: DO_IT });
});

describe("callLiveFor", () => {
  beforeEach(() => {
    state.liveEnabled = true;
  });

  it.effect("serves the listener state, echoes, headline, moments, agenda and Do its so far", () =>
    Effect.gen(function* () {
      const callId = createId();

      yield* seedCall({ callId, status: "live", startedAt: new Date(0) });
      yield* seedLiveState(callId);

      expect(yield* callLiveFor({ callId, auth: FABIA_AUTH })).toStrictEqual({
        listener: "listening",
        echoes: [ECHO],
        headline: HEADLINE,
        moments: [MOMENT],
        agenda: AGENDA,
        doIts: [DO_IT],
        offRecordSince: null,
      });
    }).pipe(provide),
  );

  it.effect("says the room is not listening when nothing was stored or it is unreadable", () =>
    Effect.gen(function* () {
      const redis = yield* RedisClientService;
      const callId = createId();

      yield* seedCall({ callId, status: "live", startedAt: new Date(0) });

      const empty = yield* callLiveFor({ callId, auth: FABIA_AUTH });

      yield* redis.set(callLiveStateKey(callId), "listening");
      yield* redis.set(callLiveEchoesKey(callId), "[{");
      yield* redis.set(callLiveHeadlineKey(callId), "{");
      yield* redis.set(callLiveMomentsKey(callId), [{ ...MOMENT, kind: "rumour" }]);
      yield* redis.set(callLiveAgendaKey(callId), { builtAt: "yesterday", items: [] });
      yield* redis.set(callLiveDoItsKey(callId), "[{");

      const unreadable = yield* callLiveFor({ callId, auth: FABIA_AUTH });

      expect(empty).toStrictEqual(SILENT);
      expect(unreadable).toStrictEqual(SILENT);
    }).pipe(provide),
  );

  it.effect("serves nothing while the flag is off or the call is not live", () =>
    Effect.gen(function* () {
      const liveCallId = createId();
      const endedCallId = createId();

      yield* seedCall({ callId: liveCallId, status: "live", startedAt: new Date(0) });
      yield* seedCall({ callId: endedCallId, status: "ended", startedAt: new Date(0) });
      yield* seedLiveState(liveCallId);
      yield* seedLiveState(endedCallId);

      const ended = yield* callLiveFor({ callId: endedCallId, auth: FABIA_AUTH });

      state.liveEnabled = false;

      const flagOff = yield* callLiveFor({ callId: liveCallId, auth: FABIA_AUTH });

      expect(ended).toStrictEqual(SILENT);
      expect(flagOff).toStrictEqual(SILENT);
    }).pipe(provide),
  );

  it.effect("refuses someone outside the call's circle", () =>
    Effect.gen(function* () {
      const callId = createId();

      yield* seedCall({ callId, status: "live", teamId: BRUNO_TEAM_ID, startedAt: new Date(0) });
      yield* seedLiveState(callId);

      const error = yield* callLiveFor({ callId, auth: FABIA_AUTH }).pipe(Effect.flip);

      expect(error).toMatchObject({ _tag: "CallAccessDeniedError", callId, reason: "notMember" });
    }).pipe(provide),
  );
});
