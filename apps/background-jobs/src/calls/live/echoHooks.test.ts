import type {
  CallAgendaWire,
  CallEchoWire,
  CallLiveItemWire,
} from "@reintersect/effect/schema/callLive";
import type { AgendaMinuteOptions } from "./agenda";
import type { DecideEchoOptions } from "./echoGate";
import type { GuestMemoryOptions } from "./guestMemory";
import type { KeptMatch, RecordKeptOptions } from "./kept";
import type { AbsentMemberTopics } from "./nudgeGate";
import type { RequestMinuteOptions } from "./requests";
import type {
  ConfirmMinuteItemsOptions,
  GroundedMinuteItem,
  ListenerCall,
  LiveTranscriptSegment,
  MinutePass,
  OnGuestJoinedOptions,
  OnLiveMinuteOptions,
  OnLiveSegmentOptions,
} from "./types";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { callLiveEchoThrottleKey, nudgeSpent } from "@reintersect/effect/calls";
import { LiveKit, MeilisearchService, RedisClientService } from "@reintersect/effect/services";
import { AnalyticsTestLayer, PosthogTest, RedisTestLayer } from "@reintersect/effect/test";
import { Effect, Fiber, Layer, Option, TestClock } from "effect";
import { vi } from "vitest";
import { SearchSyncScheduler } from "#services/searchSync";
import { CallSchedulingTest, CallSchedulingTestLayer } from "#testFixtures/callScheduling";
import { MemorySchedulingNoop } from "#testFixtures/memoryScheduling";
import { ECHO_BUDGET } from "./constants";
import { CallLiveHooksLive } from "./echoHooks";
import { listEchoes } from "./echoStore";
import { CallLiveHooks } from "./hooks";

const state = vi.hoisted(() => ({
  enabled: true,
  decisions: [] as Array<DecideEchoOptions>,
  decide: undefined as undefined | ((options: DecideEchoOptions) => unknown),
  find: undefined as undefined | (() => unknown),
  kept: [] as Array<RecordKeptOptions>,
  memory: true,
  confirmed: [] as Array<string>,
  absent: [] as Array<AbsentMemberTopics>,
  muted: [] as Array<string>,
  topicReads: 0,
  guestEcho: undefined as undefined | CallEchoWire,
  guestLookups: [] as Array<GuestMemoryOptions>,
  agenda: undefined as undefined | CallAgendaWire,
  agendaCalls: [] as Array<AgendaMinuteOptions>,
  itemCalls: [] as Array<ConfirmMinuteItemsOptions>,
  items: [] as Array<CallLiveItemWire>,
  request: undefined as undefined | CallEchoWire,
  requestFails: false,
  requestCalls: [] as Array<RequestMinuteOptions>,
}));

vi.mock("./agenda", async () => {
  const effect = await import("effect");

  return {
    agendaMinute: (options: AgendaMinuteOptions) =>
      effect.Effect.sync(() => {
        state.agendaCalls.push(options);

        return effect.Option.fromNullable(state.agenda);
      }),
  };
});

vi.mock("./items", async () => {
  const effect = await import("effect");

  return {
    confirmMinuteItems: (options: ConfirmMinuteItemsOptions) =>
      effect.Effect.sync(() => {
        state.itemCalls.push(options);

        return state.items;
      }),
  };
});

vi.mock("./requests", async () => {
  const effect = await import("effect");

  return {
    requestMinute: (options: RequestMinuteOptions) =>
      effect.Effect.suspend(() => {
        state.requestCalls.push(options);

        return state.requestFails
          ? effect.Effect.die("the request model fell over")
          : effect.Effect.succeed(effect.Option.fromNullable(state.request));
      }),
  };
});

vi.mock("#memory/flag", async () => {
  const effect = await import("effect");

  return { memoryEnabled: () => effect.Effect.sync(() => state.memory) };
});

vi.mock("./echoReads", async () => {
  const effect = await import("effect");

  return {
    echoGateReadsLive: effect.Effect.succeed({
      memoryReach: () => effect.Effect.succeed({ connected: false, publicScopes: [] }),
      confirmEntities: () => effect.Effect.sync(() => state.confirmed),
      newestProvenance: () =>
        effect.Effect.succeed(
          effect.Option.some({
            observedAt: new Date("2026-09-03T15:02:00.000Z"),
            permalink: "https://app.example/circles/all-hands/conversation/post_billing",
            quote: "Nadia owns billing end to end now.",
            sourceLabel: "Conversation · Billing handover",
          }),
        ),
    }),
  };
});

vi.mock("./absentReads", async () => {
  const effect = await import("effect");

  return {
    absentReadsLive: effect.Effect.succeed({
      circleMembers: () =>
        effect.Effect.sync(() =>
          state.absent.map(({ firstName, memberId }) => ({ firstName, memberId })),
        ),
      topicsFor: () =>
        effect.Effect.sync(() => {
          state.topicReads += 1;

          return state.absent.map(({ entities, memberId, ownerships }) => ({
            memberId,
            entities,
            ownerships,
          }));
        }),
      nudgeable: ({ memberIds }: { readonly memberIds: ReadonlyArray<string> }) =>
        effect.Effect.sync(() => memberIds.filter((memberId) => !state.muted.includes(memberId))),
    }),
  };
});

vi.mock("./guestMemory", async () => {
  const effect = await import("effect");

  return {
    guestMemoryEcho: (options: GuestMemoryOptions) =>
      effect.Effect.sync(() => {
        state.guestLookups.push(options);

        return effect.Option.fromNullable(state.guestEcho);
      }),
  };
});

vi.mock("./flag", async () => {
  const effect = await import("effect");

  return { callsLiveEnabled: () => effect.Effect.sync(() => state.enabled) };
});

vi.mock("./echoGate", () => ({
  decideEcho: (options: DecideEchoOptions) => {
    state.decisions.push(options);

    return state.decide?.(options);
  },
}));

vi.mock("./kept", async () => {
  const effect = await import("effect");

  return {
    findKept: () => state.find?.() ?? effect.Effect.succeedNone,
    recordKept: (options: RecordKeptOptions) =>
      effect.Effect.sync(() => {
        state.kept.push(options);
      }),
  };
});

const CALL_ID = "call_hooks_1";

const SEGMENT: LiveTranscriptSegment = {
  id: "segment_9",
  seq: 9,
  participantIdentity: "member:mem_bruno",
  name: "Bruno",
  startMs: 60_000,
  endMs: 64_000,
  text: "I've sent the vendor contract to legal already.",
  final: true,
  participantId: "participant_bruno",
  listenSessionId: "listen_session_1",
  trackSid: "TR_bruno",
  transcriptVersion: 1,
};

const EVENT = {
  callId: CALL_ID,
  organizationId: "org_1",
  teamId: "team_1",
  postId: "post_1",
  teamSlug: "all-hands",
  transcriptVersion: 1,
  createdByMemberId: "mem_bruno",
  createdByUserId: "user_bruno",
  segment: SEGMENT,
  window: [SEGMENT],
} satisfies OnLiveSegmentOptions;

const echo = (id: string, kind: CallEchoWire["kind"] = "decision"): CallEchoWire => ({
  id,
  kind,
  text: "Billing moves to the platform circle in October.",
  quote: "Let's move billing over in October.",
  permalink: null,
  observedAt: new Date("2026-09-03T15:02:00.000Z"),
  sourceLabel: "Call · Kickoff · 1:05",
  memberId: null,
  action: null,
  atMs: null,
});

const MATCH: KeptMatch = {
  commitment: { id: "mem_promise", text: "Bruno: Send the vendor contract to legal." },
  speakerMemberId: "mem_bruno",
};

const decideWith = (decided: Option.Option<CallEchoWire>) => {
  state.decide = () => Effect.succeed(decided);
};

const hearKept = () => {
  state.find = () => Effect.succeed(Option.some(MATCH));
};

const TestLayer = CallLiveHooksLive.pipe(
  Layer.provideMerge(
    Layer.mergeAll(
      RedisTestLayer,
      AnalyticsTestLayer,
      Layer.succeed(AgentMemory, {} as never),
      Layer.succeed(LiveKit, {} as never),
      Layer.succeed(MeilisearchService, {} as never),
      Layer.succeed(PrismaService, {} as never),
      Layer.succeed(SearchSyncScheduler, {} as never),
      CallSchedulingTestLayer,
      MemorySchedulingNoop,
    ),
  ),
);

const CALL: ListenerCall = {
  callId: CALL_ID,
  roomName: `call_${CALL_ID}`,
  organizationId: "org_1",
  teamId: "team_1",
  postId: "post_1",
  teamSlug: "all-hands",
  createdByMemberId: "mem_bruno",
  createdByUserId: "user_bruno",
};

const NADIA: AbsentMemberTopics = {
  memberId: "mem_nadia",
  firstName: "Nadia",
  away: false,
  entities: ["billing"],
  ownerships: [{ relation: "owns", entity: "billing", object: "billing", memoryId: "mem_owns" }],
};

const MINUTE: OnLiveMinuteOptions = {
  call: CALL,
  nowMs: 120_000,
  segments: [
    {
      ...SEGMENT,
      text: "Billing is still double charging the annual plans, somebody needs to look.",
    },
  ],
  moments: [],
  headline: Option.none(),
  pass: Option.none(),
  present: [{ identity: "member:mem_bruno", kind: "member", microphone: true }],
  away: [],
};

const NOTE: GroundedMinuteItem = {
  id: `${CALL_ID}_note_9_mem_nadia`,
  kind: "note",
  text: "Check the double charging on annual plans",
  quote: SEGMENT.text,
  seq: 9,
  atMs: 60_000,
  transcriptVersion: 1,
  speakerParticipantId: "participant_bruno",
  ownerParticipantId: Option.none(),
  addresseeMemberId: Option.some("mem_nadia"),
  addresseePersonId: Option.none(),
  addresseeParticipantId: Option.none(),
};

const heard = (items: ReadonlyArray<GroundedMinuteItem>): Option.Option<MinutePass> =>
  Option.some({ headline: Option.none(), topics: ["Annual plan billing"], items, covered: [] });

const CONFIRMED: CallLiveItemWire = {
  id: NOTE.id,
  kind: "note",
  status: "open",
  text: NOTE.text,
  quote: NOTE.quote,
  seq: 9,
  atMs: 60_000,
  speakerIdentity: "member:mem_bruno",
  speakerName: "Bruno",
  ownerParticipantId: null,
  ownerIdentity: null,
  ownerName: null,
  ownerMemberId: null,
  addresseeMemberId: "mem_nadia",
  addresseeName: "Nadia",
  reachesAt: null,
  createdAt: new Date("2026-09-27T10:01:00.000Z"),
};

const BILLING_MOMENT = {
  id: "segment_9_agreement",
  kind: "agreement" as const,
  atMs: 64_000,
  seq: 9,
  participantIdentity: "member:mem_bruno",
  name: "Bruno",
  text: "So we agree, billing gets fixed before Friday.",
  mentionedMemberId: null,
};

const AGENDA: CallAgendaWire = {
  builtAt: new Date("2026-09-27T10:00:00.000Z"),
  items: [
    {
      id: "question_call_last_0",
      kind: "question",
      text: "Do we keep the free tier?",
      sourceLabel: "Last call · Sep 3",
      permalink: null,
      memberId: null,
      coveredAt: null,
      coveredQuote: null,
      coveredSeq: null,
    },
  ],
};

const GUEST: OnGuestJoinedOptions = {
  call: CALL,
  identity: "guest:participant_alex",
  participantId: "participant_alex",
  name: "Alex Kim",
  email: "alex@acme.com",
  verified: true,
};

const guestEcho: CallEchoWire = {
  ...echo(`${CALL_ID}_guest_participant_alex`, "guest"),
  text: "Last call with Alex · Sep 2: Alex asked for SSO before the renewal",
};

const shownEvents = PosthogTest.pipe(
  Effect.flatMap((posthog) => posthog.getCapturedEvents),
  Effect.map((events) => events.filter(({ event }) => event === "call_echo_shown")),
);

describe("CallLiveHooksLive", () => {
  beforeEach(() => {
    state.enabled = true;
    state.decisions = [];
    state.decide = undefined;
    state.find = undefined;
    state.kept = [];
    state.memory = true;
    state.confirmed = [];
    state.absent = [];
    state.muted = [];
    state.topicReads = 0;
    state.guestEcho = undefined;
    state.guestLookups = [];
    state.agenda = undefined;
    state.agendaCalls = [];
    state.itemCalls = [];
    state.items = [];
    state.request = undefined;
    state.requestFails = false;
    state.requestCalls = [];
  });

  it.effect("shows one echo per throttle window and captures it once", () =>
    Effect.gen(function* () {
      const hooks = yield* CallLiveHooks;

      decideWith(Option.some(echo("first")));

      const first = yield* hooks.onSegment(EVENT);
      const second = yield* hooks.onSegment(EVENT);
      const shown = yield* shownEvents;

      expect(Option.getOrThrow(first)).toStrictEqual(echo("first"));
      expect(second).toStrictEqual(Option.none());
      expect(state.decisions).toHaveLength(1);
      expect(yield* listEchoes(CALL_ID)).toStrictEqual([echo("first")]);
      expect(shown).toHaveLength(1);
      expect(shown[0]?.properties).toMatchObject({
        $insert_id: "echo-first",
        call_id: CALL_ID,
        kind: "decision",
      });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("hands the gate every source already echoed on the call", () =>
    Effect.gen(function* () {
      const hooks = yield* CallLiveHooks;
      const redis = yield* RedisClientService;

      decideWith(Option.some(echo("first")));
      yield* hooks.onSegment(EVENT);
      yield* redis.delete(callLiveEchoThrottleKey(CALL_ID));
      decideWith(Option.some(echo("second")));
      yield* hooks.onSegment(EVENT);

      expect(state.decisions.map(({ alreadyEchoed }) => [...alreadyEchoed])).toStrictEqual([
        [],
        ["first"],
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("stays silent while the flag is off", () =>
    Effect.gen(function* () {
      const hooks = yield* CallLiveHooks;

      state.enabled = false;
      decideWith(Option.some(echo("first")));
      hearKept();

      expect(yield* hooks.onSegment(EVENT)).toStrictEqual(Option.none());
      expect(state.decisions).toHaveLength(0);
      expect(state.kept).toStrictEqual([]);
      expect(yield* listEchoes(CALL_ID)).toStrictEqual([]);
      expect(yield* shownEvents).toHaveLength(0);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("records a kept promise with the segment that closed it and shows its echo", () =>
    Effect.gen(function* () {
      const hooks = yield* CallLiveHooks;

      decideWith(Option.some(echo("kept", "kept")));
      hearKept();

      const shown = yield* hooks.onSegment(EVENT);

      expect(Option.getOrThrow(shown)).toStrictEqual(echo("kept", "kept"));
      expect(yield* listEchoes(CALL_ID)).toStrictEqual([echo("kept", "kept")]);
      expect(yield* shownEvents).toHaveLength(1);
      expect(state.kept).toStrictEqual([
        {
          callId: CALL_ID,
          memoryId: "mem_promise",
          organizationId: "org_1",
          postId: "post_1",
          segment: SEGMENT,
          speakerMemberId: "mem_bruno",
          transcriptVersion: 1,
        },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("records a kept promise it cannot cite without showing an echo", () =>
    Effect.gen(function* () {
      const hooks = yield* CallLiveHooks;

      decideWith(Option.none());
      hearKept();

      expect(yield* hooks.onSegment(EVENT)).toStrictEqual(Option.none());
      expect(state.kept.map(({ memoryId }) => memoryId)).toStrictEqual(["mem_promise"]);
      expect(yield* listEchoes(CALL_ID)).toStrictEqual([]);
      expect(yield* shownEvents).toHaveLength(0);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("records a kept promise while the room's echo slot is taken", () =>
    Effect.gen(function* () {
      const hooks = yield* CallLiveHooks;

      decideWith(Option.some(echo("first")));
      yield* hooks.onSegment(EVENT);
      decideWith(Option.some(echo("kept", "kept")));
      hearKept();

      expect(yield* hooks.onSegment(EVENT)).toStrictEqual(Option.none());
      expect(state.decisions).toHaveLength(1);
      expect(state.kept.map(({ memoryId }) => memoryId)).toStrictEqual(["mem_promise"]);
      expect(yield* listEchoes(CALL_ID)).toStrictEqual([echo("first")]);
      expect(yield* shownEvents).toHaveLength(1);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("records a kept promise the echo gate gave up waiting for", () =>
    Effect.gen(function* () {
      const hooks = yield* CallLiveHooks;

      state.find = () => Effect.sleep("1 second").pipe(Effect.as(Option.some(MATCH)));
      state.decide = ({ kept }: DecideEchoOptions) =>
        kept.pipe(Effect.timeoutOption(ECHO_BUDGET), Effect.as(Option.none<CallEchoWire>()));

      const fiber = yield* Effect.fork(hooks.onSegment(EVENT));

      yield* TestClock.adjust("1 second");

      expect(yield* Fiber.join(fiber)).toStrictEqual(Option.none());
      expect(state.kept.map(({ memoryId }) => memoryId)).toStrictEqual(["mem_promise"]);
      expect(yield* shownEvents).toHaveLength(0);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("gives up on a kept promise after its own budget and still shows the echo", () =>
    Effect.gen(function* () {
      const hooks = yield* CallLiveHooks;

      state.find = () => Effect.never;
      decideWith(Option.some(echo("first")));

      const fiber = yield* Effect.fork(hooks.onSegment(EVENT));

      yield* TestClock.adjust("2 seconds");

      expect(Option.getOrThrow(yield* Fiber.join(fiber))).toStrictEqual(echo("first"));
      expect(state.kept).toStrictEqual([]);
      expect(yield* shownEvents).toHaveLength(1);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("keeps the echo when analytics fails", () =>
    Effect.gen(function* () {
      const hooks = yield* CallLiveHooks;
      const posthog = yield* PosthogTest;

      yield* posthog.failCaptures;
      decideWith(Option.some(echo("first")));

      expect(Option.getOrThrow(yield* hooks.onSegment(EVENT))).toStrictEqual(echo("first"));
      expect(yield* listEchoes(CALL_ID)).toStrictEqual([echo("first")]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("keeps the absent seat silent while agent memory is off", () =>
    Effect.gen(function* () {
      const hooks = yield* CallLiveHooks;

      state.memory = false;
      state.confirmed = ["billing"];
      state.absent = [NADIA];
      state.guestEcho = guestEcho;

      expect((yield* hooks.onMinute(MINUTE)).echoes).toStrictEqual([]);
      expect(yield* hooks.onGuestJoined(GUEST)).toStrictEqual(Option.none());
      expect(state.topicReads).toBe(0);
      expect(state.guestLookups).toStrictEqual([]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("keeps the absent seat silent while the calls live flag is off", () =>
    Effect.gen(function* () {
      const hooks = yield* CallLiveHooks;

      state.enabled = false;
      state.confirmed = ["billing"];
      state.absent = [NADIA];

      expect((yield* hooks.onMinute(MINUTE)).echoes).toStrictEqual([]);
      expect(state.topicReads).toBe(0);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("says who owns the topic and isn't here, once per call", () =>
    Effect.gen(function* () {
      const hooks = yield* CallLiveHooks;
      const scheduling = yield* CallSchedulingTest;

      state.confirmed = ["billing"];
      state.absent = [NADIA];

      const [missing] = (yield* hooks.onMinute(MINUTE)).echoes;

      expect(missing).toMatchObject({
        id: `${CALL_ID}_missing_mem_nadia`,
        kind: "missing",
        text: "Nadia owns billing and isn't here",
        memberId: "mem_nadia",
        action: "askToJoin",
      });
      expect((yield* hooks.onMinute(MINUTE)).echoes).toStrictEqual([]);
      expect((yield* listEchoes(CALL_ID)).map(({ id }) => id)).toStrictEqual([
        `${CALL_ID}_missing_mem_nadia`,
      ]);
      expect((yield* shownEvents).map(({ properties }) => properties?.kind)).toStrictEqual([
        "missing",
      ]);
      expect(yield* scheduling.getScheduled).toStrictEqual([]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("nudges the owner when the room names their topic instead of asking the room", () =>
    Effect.gen(function* () {
      const hooks = yield* CallLiveHooks;
      const scheduling = yield* CallSchedulingTest;

      state.confirmed = ["billing"];
      state.absent = [NADIA];

      const { echoes } = yield* hooks.onMinute({ ...MINUTE, moments: [BILLING_MOMENT] });

      expect(echoes).toStrictEqual([]);
      expect(yield* scheduling.getScheduled).toStrictEqual([
        {
          kind: "nudge",
          options: {
            callId: CALL_ID,
            memberId: "mem_nadia",
            reason: "topic",
            entity: "billing",
            quote: BILLING_MOMENT.text,
            askedByMemberId: null,
            whileAway: false,
          },
        },
      ]);
      expect(
        (yield* hooks.onMinute({ ...MINUTE, moments: [BILLING_MOMENT] })).echoes,
      ).toStrictEqual([]);
      expect(yield* scheduling.getScheduled).toHaveLength(1);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("leaves a muted owner's nudge unspent when the room names their topic", () =>
    Effect.gen(function* () {
      const hooks = yield* CallLiveHooks;
      const scheduling = yield* CallSchedulingTest;

      state.confirmed = ["billing"];
      state.absent = [NADIA];
      state.muted = [NADIA.memberId];

      yield* hooks.onMinute({ ...MINUTE, moments: [BILLING_MOMENT] });

      expect(yield* scheduling.getScheduled).toStrictEqual([]);
      expect(yield* nudgeSpent({ callId: CALL_ID, memberId: NADIA.memberId })).toBe(false);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("remembers a guest once per call and captures the line", () =>
    Effect.gen(function* () {
      const hooks = yield* CallLiveHooks;

      state.guestEcho = guestEcho;

      expect(yield* hooks.onGuestJoined(GUEST)).toStrictEqual(Option.some(guestEcho));
      expect(yield* hooks.onGuestJoined(GUEST)).toStrictEqual(Option.none());
      expect(state.guestLookups).toHaveLength(1);
      expect(yield* listEchoes(CALL_ID)).toStrictEqual([guestEcho]);
      expect((yield* shownEvents).map(({ properties }) => properties?.kind)).toStrictEqual([
        "guest",
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("runs every minute step on one shared reading of the room", () =>
    Effect.gen(function* () {
      const hooks = yield* CallLiveHooks;
      const request = { ...echo(`${CALL_ID}_ask_9_none`, "request"), atMs: 60_000 };
      const pass = heard([NOTE]);

      state.confirmed = ["billing"];
      state.absent = [NADIA];
      state.request = request;
      state.agenda = AGENDA;
      state.items = [CONFIRMED];

      const outcome = yield* hooks.onMinute({ ...MINUTE, pass });

      expect(outcome.echoes.map(({ kind }) => kind)).toStrictEqual(["missing", "request"]);
      expect(outcome.agenda).toStrictEqual(Option.some(AGENDA));
      expect(outcome.items).toStrictEqual([CONFIRMED]);
      expect(state.agendaCalls).toHaveLength(1);
      expect(state.agendaCalls[0]).toMatchObject({ pass, remembering: true });
      expect(state.requestCalls[0]).toMatchObject({ pass });
      expect(state.itemCalls).toStrictEqual([
        { call: CALL, nowMs: 120_000, items: [NOTE], remembering: true },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("confirms the minute's items without remembering while agent memory is off", () =>
    Effect.gen(function* () {
      const hooks = yield* CallLiveHooks;

      state.memory = false;
      state.confirmed = ["billing"];
      state.absent = [NADIA];

      yield* hooks.onMinute({ ...MINUTE, pass: heard([NOTE]) });

      expect(state.topicReads).toBe(0);
      expect(state.itemCalls.map(({ remembering }) => remembering)).toStrictEqual([false]);
      expect(state.agendaCalls[0]).toMatchObject({ remembering: false });
      expect(state.requestCalls).toHaveLength(1);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("confirms every minute the pass ran, even with nothing new, and none it skipped", () =>
    Effect.gen(function* () {
      const hooks = yield* CallLiveHooks;

      const quiet = yield* hooks.onMinute({ ...MINUTE, pass: heard([]) });
      const skipped = yield* hooks.onMinute(MINUTE);

      expect([quiet.items, skipped.items]).toStrictEqual([[], []]);
      expect(state.itemCalls).toStrictEqual([
        { call: CALL, nowMs: 120_000, items: [], remembering: true },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("runs no minute step while the calls live flag is off", () =>
    Effect.gen(function* () {
      const hooks = yield* CallLiveHooks;

      state.enabled = false;
      state.agenda = AGENDA;

      expect(yield* hooks.onMinute({ ...MINUTE, pass: heard([NOTE]) })).toStrictEqual({
        echoes: [],
        agenda: Option.none(),
        items: [],
      });
      expect(state.agendaCalls).toStrictEqual([]);
      expect(state.itemCalls).toStrictEqual([]);
      expect(state.requestCalls).toStrictEqual([]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("keeps the other steps when the request step fails", () =>
    Effect.gen(function* () {
      const hooks = yield* CallLiveHooks;

      state.confirmed = ["billing"];
      state.absent = [NADIA];
      state.requestFails = true;
      state.agenda = AGENDA;

      const outcome = yield* hooks.onMinute(MINUTE);

      expect(outcome.echoes.map(({ kind }) => kind)).toStrictEqual(["missing"]);
      expect(outcome.agenda).toStrictEqual(Option.some(AGENDA));
    }).pipe(Effect.provide(TestLayer)),
  );
});
