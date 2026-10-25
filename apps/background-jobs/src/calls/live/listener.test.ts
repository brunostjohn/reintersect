import type {
  CallEcho,
  OnGuestJoinedOptions,
  OnLiveMinuteOptions,
  RoomIdentity,
  RoomPublishOptions,
  RoomSession,
  RoomSessionEvent,
} from "#calls/live/types";
import type { ScheduleCallListenOptions } from "#calls/scheduling";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService, SANDBOX_ORG_ID } from "@reintersect/database";
import {
  callListenerLeaseName,
  callLiveStateKey,
  openListenSession,
} from "@reintersect/effect/calls";
import {
  CALL_AWAY_UNTIL_ATTRIBUTE,
  CALL_ECHO_TOPIC,
  CALL_LISTENER_TOPIC,
} from "@reintersect/effect/schema/callLive";
import {
  LiveKit,
  LiveTranscription,
  type LiveTranscriptionConnection,
  type LiveTranscriptionError,
  type LiveTranscriptionResult,
  Persons,
  RedisClientService,
  S3Service,
  SpeakerDiarizationDisabled,
  SpeakerEmbeddingDisabled,
  Voiceprints,
} from "@reintersect/effect/services";
import { AnalyticsTestLayer, PosthogTest } from "@reintersect/effect/test";
import { BRUNO_MEMBER_ID } from "@reintersect/zero/test";
import {
  Array,
  ConfigProvider,
  Deferred,
  Duration,
  Effect,
  Fiber,
  Layer,
  Mailbox,
  Option,
  Queue,
  Ref,
  Stream,
  TestClock,
} from "effect";
import { CallTestLayer, seedCall } from "#calls/callTestFixtures";
import { CallLiveHooks, CallLiveHooksNoop } from "#calls/live/hooks";
import { callListenerLease } from "#calls/live/lease";
import { listenToCall } from "#calls/live/listener";
import { CallMinuteModel } from "#calls/live/minuteModel";
import { CallRoomSessions } from "#calls/live/roomSession";
import { CallScheduling } from "#calls/scheduling";
import { callSchedulingNoop } from "#testFixtures/callScheduling";

const LIVEKIT_URL = "wss://livekit.test";
const BRUNO_IDENTITY = `member:${BRUNO_MEMBER_ID}`;
const BRUNO: RoomIdentity = { identity: BRUNO_IDENTITY, kind: "member", microphone: true };
const TRACK_SID = "TR_bruno_mic";

interface MakeRoomOptions {
  readonly events?: ReadonlyArray<RoomSessionEvent>;
  readonly people?: ReadonlyArray<RoomIdentity>;
}

const makeRoom = ({ events = [], people = [] }: MakeRoomOptions = {}) => {
  const queue = Effect.runSync(Queue.unbounded<RoomSessionEvent>());
  const present = Ref.unsafeMake(people);
  const listening = Effect.runSync(Deferred.make<void>());
  const connects: string[] = [];
  const published: RoomPublishOptions[] = [];

  Effect.runSync(Queue.offerAll(queue, events));

  const session: RoomSession = {
    events: Stream.fromQueue(queue),
    publish: (options) =>
      Effect.sync(() => void published.push(options)).pipe(
        Effect.zipRight(
          Effect.when(
            Deferred.succeed(listening, undefined),
            () => options.topic === CALL_LISTENER_TOPIC,
          ),
        ),
        Effect.asVoid,
      ),
    remoteIdentities: Ref.get(present),
  };
  const layer = Layer.succeed(
    CallRoomSessions,
    CallRoomSessions.make({
      connect: ({ token }) => Effect.sync(() => void connects.push(token)).pipe(Effect.as(session)),
    }),
  );

  return {
    connects,
    published,
    layer,
    offer: (event: RoomSessionEvent) => Queue.offer(queue, event),
    setPeople: (next: ReadonlyArray<RoomIdentity>) => Ref.set(present, next),
    awaitListening: Deferred.await(listening),
  };
};

type FakeRoom = ReturnType<typeof makeRoom>;

const makeTranscription = () => {
  const connected = Effect.runSync(Queue.unbounded<number>());
  const finished = Effect.runSync(Queue.unbounded<number>());
  const counter = { connects: 0 };

  const layer = Layer.succeed(LiveTranscription, {
    connect: () =>
      Effect.gen(function* () {
        counter.connects += 1;

        const id = counter.connects;
        const results = yield* Mailbox.make<LiveTranscriptionResult, LiveTranscriptionError>();

        yield* Effect.addFinalizer(() => results.end);
        yield* Queue.offer(connected, id);

        return {
          send: () => Effect.void,
          keepAlive: Effect.void,
          finish: Queue.offer(finished, id).pipe(Effect.asVoid),
          results: Mailbox.toStream(results),
        } satisfies LiveTranscriptionConnection;
      }),
  });

  return {
    counter,
    layer,
    nextConnect: Queue.take(connected),
    nextFinish: Queue.take(finished),
  };
};

const idleTranscription = Layer.succeed(LiveTranscription, { connect: () => Effect.never });

const liveKitLayer = Layer.succeed(LiveKit, {
  mintToken: () => Effect.succeed("listener-token"),
  removeParticipant: () => Effect.void,
} as unknown as LiveKit);

interface RecordedListen {
  readonly options: ScheduleCallListenOptions;
  readonly leaseHeld: boolean;
}

const leaseAwareScheduling = (recorded: RecordedListen[]) =>
  Layer.effect(
    CallScheduling,
    Effect.map(RedisClientService, (redis) => ({
      ...callSchedulingNoop,
      scheduleListen: (options: ScheduleCallListenOptions) =>
        redis.synchronizedMutex(callListenerLeaseName(options.callId)).isLocked.pipe(
          Effect.orDie,
          Effect.tap((leaseHeld) => Effect.sync(() => recorded.push({ options, leaseHeld }))),
          Effect.asVoid,
        ),
    })),
  );

interface TestLayerOptions {
  readonly transcription?: Layer.Layer<LiveTranscription>;
  readonly scheduling?: Layer.Layer<CallScheduling, never, RedisClientService>;
  readonly hooks?: Layer.Layer<CallLiveHooks>;
}

const minuteModel = Layer.succeed(CallMinuteModel, {
  generate: () =>
    Effect.succeed({
      headline: "on the pricing page now",
      topics: ["Pricing page"],
      items: [],
      covered: [],
    }),
});

const s3Layer = Layer.succeed(S3Service, {
  uploadFile: () => Effect.void,
  deleteFiles: () => Effect.void,
} as never);

const voiceLayer = Layer.mergeAll(
  SpeakerDiarizationDisabled,
  SpeakerEmbeddingDisabled,
  Persons.DefaultWithoutDependencies.pipe(
    Layer.provideMerge(Voiceprints.DefaultWithoutDependencies.pipe(Layer.provideMerge(s3Layer))),
  ),
);

const testLayer = (room: FakeRoom, { transcription, scheduling, hooks }: TestLayerOptions = {}) =>
  Layer.mergeAll(
    room.layer,
    liveKitLayer,
    transcription ?? idleTranscription,
    scheduling ?? Layer.empty,
    hooks ?? CallLiveHooksNoop,
    minuteModel,
    AnalyticsTestLayer,
    voiceLayer,
  ).pipe(Layer.provideMerge(CallTestLayer));

const echoOf = (id: string, kind: CallEcho["kind"]): CallEcho => ({
  id,
  kind,
  text: kind === "guest" ? "Last call with Greta · Sep 2" : "Nadia owns billing and isn't here",
  quote: null,
  permalink: null,
  observedAt: new Date("2026-09-02T10:00:00.000Z"),
  sourceLabel: null,
  memberId: kind === "missing" ? "member-nadia" : null,
  action: kind === "missing" ? "askToJoin" : null,
  atMs: null,
});

interface RecordedHooks {
  readonly minutes: OnLiveMinuteOptions[];
  readonly guests: OnGuestJoinedOptions[];
}

const recordingHooks = (recorded: RecordedHooks) =>
  Layer.succeed(CallLiveHooks, {
    onSegment: () => Effect.succeedNone,
    onMinute: (options) =>
      Effect.sync(() => {
        recorded.minutes.push(options);

        return {
          echoes: [echoOf(`missing-${recorded.minutes.length}`, "missing")],
          agenda: Option.none(),
          items: [],
        };
      }),
    onGuestJoined: (options) =>
      Effect.sync(() => {
        recorded.guests.push(options);

        return Option.some(echoOf("guest-1", "guest"));
      }),
  });

const realPause = Effect.promise(() => new Promise<void>((resolve) => setTimeout(resolve, 20)));

const waitFor = (done: () => boolean) => realPause.pipe(Effect.repeat({ until: done, times: 250 }));

const echoPublishes = (room: FakeRoom) =>
  room.published.filter(({ topic }) => topic === CALL_ECHO_TOPIC);

const guestEchoes = (room: FakeRoom) =>
  echoPublishes(room).filter(({ payload }) => (payload as { kind?: string }).kind === "guest");

const withConfig = (entries: ReadonlyArray<readonly [string, string]>) =>
  Effect.withConfigProvider(
    ConfigProvider.fromMap(new Map([["LIVEKIT_URL", LIVEKIT_URL], ...entries])),
  );

const settle = Effect.forEach(Array.range(1, 25), () => Effect.yieldNow(), { discard: true });

const sessionsOf = (callId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.callListenSession.findMany({
      where: { callId },
      select: { endedAt: true, endReason: true, segmentCount: true },
    }),
  );

const subscribed = (
  audio: Stream.Stream<Int16Array>,
  release: Effect.Effect<void> = Effect.void,
): RoomSessionEvent => ({
  _tag: "trackSubscribed",
  trackSid: TRACK_SID,
  participantIdentity: BRUNO_IDENTITY,
  name: "Bruno",
  audio: { subscribedAtMs: 0, sinceSubscribed: audio, fromNow: audio, release },
});

const closingAudio = (closed: string[], label: string) =>
  Stream.never.pipe(Stream.ensuring(Effect.sync(() => void closed.push(label))));

const startListening = (callId: string) => listenToCall(callId).pipe(withConfig([]), Effect.fork);

describe("listenToCall", () => {
  it.effect(
    "does nothing when live calls are off",
    () => {
      const room = makeRoom();

      return Effect.gen(function* () {
        yield* seedCall({ callId: "listen-off", status: "live" });

        yield* listenToCall("listen-off").pipe(withConfig([["IN_PLAYWRIGHT", "true"]]));

        expect(room.connects).toEqual([]);
      }).pipe(Effect.provide(testLayer(room)));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "leaves the call to the listener that already holds it",
    () => {
      const room = makeRoom();

      return Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedCall({ callId: "listen-held", status: "live" });

        const lease = yield* callListenerLease("listen-held");

        yield* lease.lock;
        yield* listenToCall("listen-held").pipe(withConfig([]));

        expect(room.connects).toEqual([]);
        expect(yield* db.callListenSession.count({ where: { callId: "listen-held" } })).toBe(0);
      }).pipe(Effect.scoped, Effect.provide(testLayer(room)));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "closes its session and tells the room it stopped when the room goes away",
    () => {
      const room = makeRoom({ events: [{ _tag: "disconnected", reason: "ROOM_DELETED" }] });

      return Effect.gen(function* () {
        const db = yield* PrismaService;
        const redis = yield* RedisClientService;

        yield* seedCall({ callId: "listen-room", status: "live" });

        yield* listenToCall("listen-room").pipe(withConfig([]));

        const call = yield* db.call.findUniqueOrThrow({
          where: { id: "listen-room" },
          select: { transcriptVersion: true },
        });
        const listenerStates = room.published
          .filter(({ topic }) => topic === CALL_LISTENER_TOPIC)
          .map(({ payload }) => payload);

        expect(room.connects).toEqual(["listener-token"]);
        expect(yield* sessionsOf("listen-room")).toEqual([
          { endedAt: expect.any(Date), endReason: "room", segmentCount: 0 },
        ]);
        expect(call.transcriptVersion).toBe(1);
        expect(listenerStates).toEqual([{ state: "listening", voices: [] }, { state: "down" }]);
        expect(JSON.parse((yield* redis.get(callLiveStateKey("listen-room"))) ?? "null")).toEqual({
          state: "down",
        });
        expect(yield* (yield* callListenerLease("listen-room")).isLocked).toBe(false);
      }).pipe(Effect.provide(testLayer(room)));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "leaves a room nobody has been in for the grace period without asking to come back",
    () => {
      const room = makeRoom({ people: [BRUNO] });
      const recorded: RecordedListen[] = [];

      return Effect.gen(function* () {
        const posthog = yield* PosthogTest;

        yield* seedCall({ callId: "listen-empty", status: "live" });

        const fiber = yield* startListening("listen-empty");

        yield* room.awaitListening;
        yield* room.setPeople([]);
        yield* room.offer({ _tag: "participantDisconnected", identity: BRUNO_IDENTITY });
        yield* settle;
        yield* TestClock.adjust(Duration.seconds(30));
        yield* Fiber.join(fiber);

        const dropped = (yield* posthog.getCapturedEvents).filter(
          ({ event }) => event === "call_listener_dropped",
        );

        expect(yield* sessionsOf("listen-empty")).toEqual([
          { endedAt: expect.any(Date), endReason: "room_empty", segmentCount: 0 },
        ]);
        expect(recorded).toEqual([]);
        expect(dropped).toEqual([]);
        expect(yield* (yield* callListenerLease("listen-empty")).isLocked).toBe(false);
      }).pipe(Effect.provide(testLayer(room, { scheduling: leaseAwareScheduling(recorded) })));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "stays while someone rejoins before the empty-room grace runs out",
    () => {
      const room = makeRoom({ people: [BRUNO] });

      return Effect.gen(function* () {
        yield* seedCall({ callId: "listen-rejoin", status: "live" });

        const fiber = yield* startListening("listen-rejoin");

        yield* room.awaitListening;
        yield* room.setPeople([]);
        yield* room.offer({ _tag: "participantDisconnected", identity: BRUNO_IDENTITY });
        yield* settle;
        yield* TestClock.adjust(Duration.seconds(20));
        yield* room.setPeople([BRUNO]);
        yield* room.offer({
          _tag: "participantConnected",
          identity: BRUNO_IDENTITY,
          kind: "member",
          name: "Bruno",
          attributes: {},
        });
        yield* settle;
        yield* TestClock.adjust(Duration.seconds(20));
        yield* settle;

        expect(Option.isNone(yield* Fiber.poll(fiber))).toBe(true);

        yield* room.offer({ _tag: "disconnected", reason: "ROOM_DELETED" });
        yield* Fiber.join(fiber);

        expect(yield* sessionsOf("listen-rejoin")).toEqual([
          { endedAt: expect.any(Date), endReason: "room", segmentCount: 0 },
        ]);
      }).pipe(Effect.provide(testLayer(room)));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "re-dispatches after a steady room drop only once its lease is released",
    () => {
      const room = makeRoom({ people: [BRUNO] });
      const recorded: RecordedListen[] = [];

      return Effect.gen(function* () {
        yield* seedCall({ callId: "listen-redispatch", status: "live" });

        const fiber = yield* startListening("listen-redispatch");

        yield* room.awaitListening;
        yield* TestClock.adjust(Duration.seconds(31));
        yield* room.offer({ _tag: "disconnected", reason: "SIGNAL_CLOSE" });
        yield* Fiber.join(fiber);

        expect(recorded).toEqual([
          {
            options: { callId: "listen-redispatch", dispatchedAtMs: 31_000, delayMs: 2000 },
            leaseHeld: false,
          },
        ]);
      }).pipe(Effect.provide(testLayer(room, { scheduling: leaseAwareScheduling(recorded) })));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "ignores a duplicate subscription and still stops the running track on unsubscribe",
    () => {
      const room = makeRoom({ people: [BRUNO] });
      const transcription = makeTranscription();
      const released: string[] = [];

      return Effect.gen(function* () {
        yield* seedCall({ callId: "listen-duplicate", status: "live" });

        const fiber = yield* startListening("listen-duplicate");

        yield* room.awaitListening;
        yield* room.offer(subscribed(Stream.never));

        expect(yield* transcription.nextConnect).toBe(1);

        yield* room.offer(
          subscribed(
            Stream.never,
            Effect.sync(() => void released.push("again")),
          ),
        );
        yield* room.offer({ _tag: "trackUnsubscribed", trackSid: TRACK_SID });

        expect(yield* transcription.nextFinish).toBe(1);
        expect(released).toEqual(["again"]);

        yield* settle;
        yield* TestClock.adjust(Duration.seconds(1));
        yield* room.offer({ _tag: "disconnected", reason: "ROOM_DELETED" });
        yield* Fiber.join(fiber);

        expect(transcription.counter.connects).toBe(1);
      }).pipe(Effect.provide(testLayer(room, { transcription: transcription.layer })));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "restarts a track re-subscribed while the old one winds down and keeps it past the grace",
    () => {
      const room = makeRoom({ people: [BRUNO] });
      const transcription = makeTranscription();
      const closed: string[] = [];

      return Effect.gen(function* () {
        yield* seedCall({ callId: "listen-resubscribe", status: "live" });

        const fiber = yield* startListening("listen-resubscribe");

        yield* room.awaitListening;
        yield* room.offer(subscribed(closingAudio(closed, "first")));

        expect(yield* transcription.nextConnect).toBe(1);

        yield* room.offer({ _tag: "trackUnsubscribed", trackSid: TRACK_SID });

        expect(yield* transcription.nextFinish).toBe(1);

        yield* room.offer(subscribed(closingAudio(closed, "second")));

        expect(yield* transcription.nextConnect).toBe(2);

        yield* settle;
        yield* TestClock.adjust(Duration.seconds(5));
        yield* settle;

        expect(closed).toEqual(["first"]);

        yield* room.offer({ _tag: "disconnected", reason: "ROOM_DELETED" });

        expect(yield* transcription.nextFinish).toBe(2);

        yield* settle;
        yield* TestClock.adjust(Duration.seconds(1));
        yield* Fiber.join(fiber);

        expect(closed).toEqual(["first", "second"]);
      }).pipe(Effect.provide(testLayer(room, { transcription: transcription.layer })));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "sends no audio while the call is off the record and picks the track up again after",
    () => {
      const room = makeRoom({ people: [BRUNO] });
      const transcription = makeTranscription();
      const closed: string[] = [];

      return Effect.gen(function* () {
        const db = yield* PrismaService;

        const setOffRecord = (since: Date | null) =>
          db.call
            .update({ where: { id: "listen-off-record" }, data: { offRecordSince: since } })
            .pipe(Effect.zipRight(room.offer({ _tag: "recordChanged" })));

        yield* seedCall({ callId: "listen-off-record", status: "live" });

        const fiber = yield* startListening("listen-off-record");

        yield* room.awaitListening;
        yield* room.offer(subscribed(closingAudio(closed, "audio")));

        expect(yield* transcription.nextConnect).toBe(1);

        yield* setOffRecord(new Date("2026-09-22T10:04:00.000Z"));

        expect(yield* transcription.nextFinish).toBe(1);

        yield* settle;
        yield* TestClock.adjust(Duration.seconds(1));
        yield* settle;

        expect(closed).toEqual(["audio"]);
        expect(transcription.counter.connects).toBe(1);

        yield* setOffRecord(null);

        expect(yield* transcription.nextConnect).toBe(2);

        yield* room.offer({ _tag: "disconnected", reason: "ROOM_DELETED" });

        expect(yield* transcription.nextFinish).toBe(2);

        yield* settle;
        yield* TestClock.adjust(Duration.seconds(1));
        yield* Fiber.join(fiber);

        expect(
          room.published
            .filter(({ topic }) => topic === CALL_LISTENER_TOPIC)
            .map(({ payload }) => payload),
        ).toEqual([{ state: "listening", voices: [] }, { state: "down" }]);
      }).pipe(Effect.provide(testLayer(room, { transcription: transcription.layer })));
    },
    { timeout: 60_000 },
  );
});

describe("listenToCall live layer", () => {
  it.effect(
    "hands the minute hook who is here and who stepped out, and sends its echoes to members",
    () => {
      const guest: RoomIdentity = {
        identity: "guest:listen-minute-guest",
        kind: "guest",
        microphone: true,
      };
      const room = makeRoom({ people: [BRUNO, guest] });
      const recorded: RecordedHooks = { minutes: [], guests: [] };

      return Effect.gen(function* () {
        yield* TestClock.setTime(Date.parse("2026-09-22T10:00:00.000Z"));
        yield* seedCall({ callId: "listen-minute", status: "live" });

        const fiber = yield* startListening("listen-minute");

        yield* room.awaitListening;
        yield* waitFor(() => echoPublishes(room).length >= 2);
        yield* room.offer({
          _tag: "participantAttributesChanged",
          identity: BRUNO_IDENTITY,
          attributes: { [CALL_AWAY_UNTIL_ATTRIBUTE]: "1790078400000" },
        });
        yield* settle;
        yield* TestClock.adjust(Duration.minutes(1));
        yield* waitFor(() => echoPublishes(room).length >= 3);
        yield* room.offer({
          _tag: "participantAttributesChanged",
          identity: BRUNO_IDENTITY,
          attributes: { [CALL_AWAY_UNTIL_ATTRIBUTE]: "" },
        });
        yield* settle;
        yield* TestClock.adjust(Duration.minutes(1));
        yield* waitFor(() => echoPublishes(room).length >= 4);
        yield* room.offer({ _tag: "disconnected", reason: "ROOM_DELETED" });
        yield* Fiber.join(fiber);

        const payloads = echoPublishes(room).map(({ payload }) => payload as { id: string });

        expect(recorded.minutes.map(({ away }) => away)).toEqual([
          [],
          [{ identity: BRUNO_IDENTITY, untilMs: 1_790_078_400_000 }],
          [],
        ]);
        expect(recorded.minutes.map(({ nowMs }) => nowMs)).toEqual([0, 60_000, 120_000]);
        expect(recorded.minutes[1]).toMatchObject({
          call: { callId: "listen-minute" },
          segments: [],
          moments: [],
          headline: Option.none(),
          present: [BRUNO, guest],
        });
        expect(recorded.guests.map(({ identity }) => identity)).toEqual([guest.identity]);
        expect(
          echoPublishes(room).map(({ destinationIdentities }) => destinationIdentities),
        ).toEqual([[BRUNO_IDENTITY], [BRUNO_IDENTITY], [BRUNO_IDENTITY], [BRUNO_IDENTITY]]);
        expect(payloads.map(({ id }) => id).sort()).toEqual([
          "guest-1",
          "missing-1",
          "missing-2",
          "missing-3",
        ]);
        expect(payloads.find(({ id }) => id === "missing-1")).toMatchObject({
          memberId: "member-nadia",
          action: "askToJoin",
        });
      }).pipe(Effect.provide(testLayer(room, { hooks: recordingHooks(recorded) })));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "asks the guest hook once per guest and shows its echo to members only",
    () => {
      const guestIdentity = "guest:listen-guest-guest";
      const guest: RoomIdentity = { identity: guestIdentity, kind: "guest", microphone: true };
      const room = makeRoom({ people: [BRUNO, guest] });
      const recorded: RecordedHooks = { minutes: [], guests: [] };
      const connected: RoomSessionEvent = {
        _tag: "participantConnected",
        identity: guestIdentity,
        kind: "guest",
        name: "Greta",
        attributes: {},
      };

      return Effect.gen(function* () {
        yield* seedCall({ callId: "listen-guest", status: "live" });

        const fiber = yield* startListening("listen-guest");

        yield* room.awaitListening;
        yield* room.offer(connected);
        yield* waitFor(() => guestEchoes(room).length >= 1);
        yield* room.offer({ _tag: "participantDisconnected", identity: guestIdentity });
        yield* room.offer(connected);
        yield* settle;
        yield* realPause;
        yield* room.offer({ _tag: "disconnected", reason: "ROOM_DELETED" });
        yield* Fiber.join(fiber);

        expect(recorded.guests).toEqual([
          {
            call: expect.objectContaining({ callId: "listen-guest" }),
            identity: guestIdentity,
            participantId: "listen-guest-guest",
            name: "Greta Guest",
            email: null,
            verified: false,
          },
        ]);
        expect(guestEchoes(room)).toEqual([
          {
            topic: CALL_ECHO_TOPIC,
            payload: expect.objectContaining({ id: "guest-1", kind: "guest" }),
            destinationIdentities: [BRUNO_IDENTITY],
          },
        ]);
      }).pipe(Effect.provide(testLayer(room, { hooks: recordingHooks(recorded) })));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "greets a person from a connected workspace like a guest, by their own name and email",
    () => {
      const externalIdentity = "external:listen-external-actor";
      const room = makeRoom({ people: [BRUNO] });
      const recorded: RecordedHooks = { minutes: [], guests: [] };

      return Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedCall({ callId: "listen-external", status: "live" });
        yield* db.user.create({
          data: {
            id: "listen-external-dana-user",
            name: "Dana",
            email: "Dana@Rocicorp.example",
            emailVerified: true,
          },
        });
        yield* db.member.create({
          data: {
            id: "listen-external-dana-member",
            organizationId: SANDBOX_ORG_ID,
            userId: "listen-external-dana-user",
            role: "member",
          },
        });
        yield* db.teamConnection.create({
          data: {
            status: "active",
            peers: {
              create: {
                id: "listen-external-peer",
                kind: "reintersect",
                role: "peer",
                status: "active",
                displayName: "Rocicorp",
              },
            },
          },
        });
        yield* db.actor.create({
          data: {
            id: "listen-external-actor",
            kind: "external",
            sourcePeerId: "listen-external-peer",
            externalUserId: "listen-external-dana-member",
            displayName: "Dana",
            externalWorkspaceName: "Rocicorp",
          },
        });
        yield* db.callParticipant.create({
          data: {
            id: "listen-external-dana",
            callId: "listen-external",
            kind: "external",
            identity: externalIdentity,
            actorId: "listen-external-actor",
            guestName: "Dana",
          },
        });

        const fiber = yield* startListening("listen-external");

        yield* room.awaitListening;
        yield* room.offer({
          _tag: "participantConnected",
          identity: externalIdentity,
          kind: "external",
          name: "Dana · Rocicorp",
          attributes: {},
        });
        yield* waitFor(() => guestEchoes(room).length >= 1);
        yield* settle;
        yield* room.offer({ _tag: "disconnected", reason: "ROOM_DELETED" });
        yield* Fiber.join(fiber);

        expect(recorded.guests).toEqual([
          {
            call: expect.objectContaining({ callId: "listen-external" }),
            identity: externalIdentity,
            participantId: "listen-external-dana",
            name: "Dana",
            email: "dana@rocicorp.example",
            verified: true,
          },
        ]);
        expect(guestEchoes(room)).toEqual([
          {
            topic: CALL_ECHO_TOPIC,
            payload: expect.objectContaining({ id: "guest-1", kind: "guest" }),
            destinationIdentities: [BRUNO_IDENTITY],
          },
        ]);
      }).pipe(Effect.provide(testLayer(room, { hooks: recordingHooks(recorded) })));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "greets a guest who was already in the room when the listener joined",
    () => {
      const guestIdentity = "guest:listen-present-guest";
      const guest: RoomIdentity = { identity: guestIdentity, kind: "guest", microphone: true };
      const room = makeRoom({ people: [BRUNO, guest] });
      const recorded: RecordedHooks = { minutes: [], guests: [] };

      return Effect.gen(function* () {
        yield* seedCall({ callId: "listen-present", status: "live" });

        const fiber = yield* startListening("listen-present");

        yield* room.awaitListening;
        yield* waitFor(() => guestEchoes(room).length >= 1);
        yield* settle;
        yield* room.offer({ _tag: "disconnected", reason: "ROOM_DELETED" });
        yield* Fiber.join(fiber);

        expect(recorded.guests).toEqual([
          expect.objectContaining({
            identity: guestIdentity,
            participantId: "listen-present-guest",
            name: "Greta Guest",
          }),
        ]);
        expect(guestEchoes(room)).toEqual([
          {
            topic: CALL_ECHO_TOPIC,
            payload: expect.objectContaining({ id: "guest-1", kind: "guest" }),
            destinationIdentities: [BRUNO_IDENTITY],
          },
        ]);
      }).pipe(Effect.provide(testLayer(room, { hooks: recordingHooks(recorded) })));
    },
    { timeout: 60_000 },
  );
});

describe("openListenSession", () => {
  it.effect(
    "refuses a call that is no longer live",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedCall({ callId: "listen-ended", status: "ended" });

        const error = yield* openListenSession({
          callId: "listen-ended",
          runId: "listen-ended-run",
          nowMs: 0,
        }).pipe(Effect.flip);

        expect(error).toMatchObject({ _tag: "CallNotLiveError", callId: "listen-ended" });
        expect(yield* db.callListenSession.count({ where: { callId: "listen-ended" } })).toBe(0);
      }).pipe(Effect.provide(CallTestLayer)),
    { timeout: 60_000 },
  );
});
