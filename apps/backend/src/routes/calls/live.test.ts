import type {
  CallAgendaWire,
  CallDoItWire,
  CallEchoWire,
  CallMomentWire,
  CallSpeakerWire,
  CallTopicsWire,
} from "@reintersect/effect/schema";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_TEAM_ID, FABIA_MEMBER_ID, PrismaService } from "@reintersect/database";
import {
  appendDoIt,
  callLiveAgendaKey,
  callLiveDoItsKey,
  callLiveEchoesKey,
  callLiveHeadlineKey,
  callLiveMomentsKey,
  callLiveSpeakersKey,
  callLiveStateKey,
  callLiveTopicsKey,
} from "@reintersect/effect/calls";
import { RedisClientService } from "@reintersect/effect/services/redis";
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

const TOPICS: CallTopicsWire = {
  revision: 3,
  topics: ["R&D grant sign-off", "pricing page"],
  atMs: 120_000,
};

const SPEAKER: CallSpeakerWire = {
  deviceIdentity: `member:${FABIA_MEMBER_ID}`,
  voiceIdentity: "voice:participant-room:1",
  index: 1,
  personId: "person-nadia",
  memberId: null,
  name: "Nadia",
  resolution: "auto",
  confidence: 0.71,
  suggestion: null,
};

const ROOM_VOICES = [{ deviceIdentity: `member:${FABIA_MEMBER_ID}`, mode: "multi" as const }];

const SILENT = {
  listener: "down",
  echoes: [],
  headline: null,
  moments: [],
  agenda: null,
  doIts: [],
  items: [],
  topics: null,
  offRecordSince: null,
  voices: [],
  speakers: [],
};

const seedLiveItem = Effect.fn("test.seedLiveItem")(function* (callId: string) {
  const db = yield* PrismaService;

  const fabia = yield* db.callParticipant.create({
    data: {
      callId,
      kind: "member",
      identity: `member:${FABIA_MEMBER_ID}`,
      memberId: FABIA_MEMBER_ID,
      present: true,
    },
  });

  return yield* db.callLiveItem.create({
    data: {
      id: `${callId}_action_4`,
      callId,
      kind: "action",
      text: "Send the pricing deck",
      quote: "I'll send the pricing deck tomorrow.",
      speakerParticipantId: fabia.id,
      ownerParticipantId: fabia.id,
      transcriptVersion: 0,
      segmentSeq: 4,
      atMs: 64_000,
    },
  });
});

const seedLiveState = Effect.fn("test.seedLiveState")(function* (callId: string) {
  const redis = yield* RedisClientService;

  yield* seedLiveItem(callId);
  yield* redis.set(callLiveTopicsKey(callId), TOPICS);
  yield* redis.set(callLiveStateKey(callId), { state: "listening", voices: ROOM_VOICES });
  yield* redis.set(callLiveSpeakersKey(callId), [SPEAKER]);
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

  it.effect(
    "serves the listener state, echoes, headline, moments, agenda, Do its, items, topics and voices",
    () =>
      Effect.gen(function* () {
        const callId = createId();

        yield* seedCall({ callId, status: "live", startedAt: new Date(0) });
        yield* seedLiveState(callId);

        const live = yield* callLiveFor({ callId, auth: FABIA_AUTH });

        expect(live).toStrictEqual({
          listener: "listening",
          echoes: [ECHO],
          headline: HEADLINE,
          moments: [MOMENT],
          agenda: AGENDA,
          doIts: [DO_IT],
          items: [expect.objectContaining({ id: `${callId}_action_4` })],
          topics: TOPICS,
          offRecordSince: null,
          voices: ROOM_VOICES,
          speakers: [SPEAKER],
        });
        expect(live.items).toMatchObject([
          {
            id: `${callId}_action_4`,
            kind: "action",
            status: "open",
            text: "Send the pricing deck",
            quote: "I'll send the pricing deck tomorrow.",
            seq: 4,
            atMs: 64_000,
            speakerIdentity: `member:${FABIA_MEMBER_ID}`,
            ownerIdentity: `member:${FABIA_MEMBER_ID}`,
            ownerMemberId: FABIA_MEMBER_ID,
            addresseeMemberId: null,
            reachesAt: null,
          },
        ]);
      }).pipe(provide),
  );

  it.effect("says when the meeting's audio is kept for a voice test", () =>
    Effect.gen(function* () {
      const redis = yield* RedisClientService;
      const callId = createId();

      yield* seedCall({ callId, status: "live", startedAt: new Date(0) });
      yield* redis.set(callLiveStateKey(callId), {
        state: "listening",
        voices: ROOM_VOICES,
        evalCapture: true,
      });

      const live = yield* callLiveFor({ callId, auth: FABIA_AUTH });

      yield* redis.set(callLiveStateKey(callId), { state: "listening", voices: ROOM_VOICES });

      const plain = yield* callLiveFor({ callId, auth: FABIA_AUTH });

      expect(live).toMatchObject({ listener: "listening", evalCapture: true });
      expect(plain).not.toHaveProperty("evalCapture");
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
      yield* redis.set(callLiveTopicsKey(callId), { revision: "three", topics: [] });
      yield* redis.set(callLiveSpeakersKey(callId), [{ ...SPEAKER, resolution: "guessed" }]);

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
