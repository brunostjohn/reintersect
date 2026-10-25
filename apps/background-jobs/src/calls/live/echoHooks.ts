import type { AgentMemory } from "@reintersect/agent-memory";
import type { PrismaService } from "@reintersect/database";
import type { CallEchoWire, CallLiveItemWire } from "@reintersect/effect/schema/callLive";
import type {
  AnalyticsService,
  LiveKit,
  MeilisearchService,
  PosthogService,
  RedisClientService,
} from "@reintersect/effect/services";
import type { CallScheduling } from "#calls/scheduling";
import type { MemoryScheduling } from "#memory/scheduling";
import type { SearchSyncScheduler } from "#services/searchSync";
import type { EchoGateReads } from "./echoReads";
import type { KeptMatch } from "./kept";
import type { RoomRelationship, RoomRelationshipKey } from "./relationshipReads";
import type { LiveMinuteOutcome, OnLiveMinuteOptions, OnLiveSegmentOptions } from "./types";
import { Array, Cache, Data, Effect, Fiber, HashSet, Layer, Option } from "effect";
import { memoryEnabled } from "#memory/flag";
import { absentReadsLive } from "./absentReads";
import { absentSeatHooks, minuteText } from "./absentSeat";
import { agendaMinute } from "./agenda";
import {
  ECHO_FLAG_CACHE_CAPACITY,
  ECHO_FLAG_CACHE_TTL,
  ECHO_MIN_WINDOW_CHARS,
  KEPT_BUDGET,
  ROOM_RELATIONSHIP_TTL,
} from "./constants";
import { decideEcho } from "./echoGate";
import { echoGateReadsLive } from "./echoReads";
import { claimEchoSlot, type EchoCall, isThrottled, keepShownEcho, listEchoes } from "./echoStore";
import { keepExternalItems } from "./externalKept";
import { callsLiveEnabled } from "./flag";
import { CallLiveHooks, QUIET_MINUTE } from "./hooks";
import { confirmMinuteItems } from "./items";
import { findKept, recordKept } from "./kept";
import { loadRoomRelationship, QUIET_ROOM } from "./relationshipReads";
import { requestMinute } from "./requests";

type EchoHookServices =
  | AgentMemory
  | AnalyticsService
  | CallScheduling
  | LiveKit
  | MeilisearchService
  | MemoryScheduling
  | PosthogService
  | PrismaService
  | RedisClientService
  | SearchSyncScheduler;

interface CallFlagKey {
  readonly callId: string;
  readonly organizationId: string;
  readonly userId: string;
}

interface HeardSegment {
  readonly event: OnLiveSegmentOptions;
  readonly kept: Effect.Effect<Option.Option<KeptMatch>>;
}

interface ShowEchoOptions extends HeardSegment {
  readonly reads: EchoGateReads;
  readonly appending: Effect.Semaphore;
  readonly room: Effect.Effect<Option.Option<RoomRelationship>>;
}

const flagKey = (call: EchoCall) =>
  Data.struct({
    callId: call.callId,
    organizationId: call.organizationId,
    userId: call.createdByUserId,
  });

const roomKey = (call: EchoCall) =>
  Data.struct({ callId: call.callId, organizationId: call.organizationId, teamId: call.teamId });

const keepPromise = ({ event, kept }: HeardSegment) =>
  kept.pipe(
    Effect.flatMap(
      Option.match({
        onNone: () => Effect.void,
        onSome: ({ commitment, speakerMemberId }) =>
          recordKept({
            callId: event.callId,
            memoryId: commitment.id,
            organizationId: event.organizationId,
            postId: event.postId,
            segment: event.segment,
            speakerMemberId,
            transcriptVersion: event.transcriptVersion,
          }),
      }),
    ),
    Effect.timeout(KEPT_BUDGET),
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Could not record a kept promise heard on a call", {
        callId: event.callId,
        cause,
      }),
    ),
  );

const showEcho = Effect.fn("calls.live.echoHooks.showEcho")(
  function* ({ event, kept, reads, appending, room }: ShowEchoOptions) {
    if (yield* isThrottled(event.callId)) return Option.none<CallEchoWire>();

    const echoes = yield* listEchoes(event.callId);
    const decided = yield* decideEcho({
      alreadyEchoed: HashSet.fromIterable(echoes.map(({ id }) => id)),
      event,
      kept,
      reads,
      room,
    });

    if (Option.isNone(decided)) return Option.none<CallEchoWire>();
    if (!(yield* claimEchoSlot(event.callId))) return Option.none<CallEchoWire>();

    const echo = decided.value;

    yield* keepShownEcho({ call: event, echo, appending });

    return Option.some(echo);
  },
  (effect, { event }) =>
    effect.pipe(
      Effect.catchAllCause((cause) =>
        Effect.logWarning("Could not decide a live echo", { callId: event.callId, cause }).pipe(
          Effect.as(Option.none<CallEchoWire>()),
        ),
      ),
    ),
);

export const CallLiveHooksLive = Layer.effect(
  CallLiveHooks,
  Effect.gen(function* () {
    const context = yield* Effect.context<EchoHookServices>();
    const reads = yield* echoGateReadsLive;
    const absentReads = yield* absentReadsLive;
    const appending = yield* Effect.makeSemaphore(1);

    const flags = yield* Cache.make({
      capacity: ECHO_FLAG_CACHE_CAPACITY,
      timeToLive: ECHO_FLAG_CACHE_TTL,
      lookup: ({ organizationId, userId }: CallFlagKey) =>
        callsLiveEnabled({ organizationId, userId }),
    });
    const memoryFlags = yield* Cache.make({
      capacity: ECHO_FLAG_CACHE_CAPACITY,
      timeToLive: ECHO_FLAG_CACHE_TTL,
      lookup: ({ organizationId, userId }: CallFlagKey) =>
        memoryEnabled({ organizationId, userId }),
    });
    const rooms = yield* Cache.make({
      capacity: ECHO_FLAG_CACHE_CAPACITY,
      timeToLive: ROOM_RELATIONSHIP_TTL,
      lookup: (key: RoomRelationshipKey) =>
        loadRoomRelationship(key).pipe(
          Effect.catchAllCause((cause) =>
            Effect.logWarning("Could not read who the circle knows in a call", {
              callId: key.callId,
              cause,
            }).pipe(Effect.as(QUIET_ROOM)),
          ),
        ),
    });

    const liveEnabled = (call: EchoCall) => flags.get(flagKey(call));
    const rememberingEnabled = (call: EchoCall) =>
      Effect.if(liveEnabled(call), {
        onTrue: () => memoryFlags.get(flagKey(call)),
        onFalse: () => Effect.succeed(false),
      });

    const onSegment = Effect.fn("calls.live.echoHooks.onSegment")(
      function* (event: OnLiveSegmentOptions) {
        if (!(yield* liveEnabled(event))) return Option.none<CallEchoWire>();

        const remembering = yield* rememberingEnabled(event);
        const room = remembering ? rooms.getOptionComplete(roomKey(event)) : Effect.succeedNone;

        yield* Effect.forkDaemon(rooms.get(roomKey(event))).pipe(Effect.when(() => remembering));
        yield* Effect.forkDaemon(reads.memoryReach(event.teamId)).pipe(
          Effect.when(() => remembering),
        );

        const detection = yield* Effect.fork(findKept({ event, reads }));
        const kept = Fiber.join(detection);
        const [echo] = yield* Effect.all(
          [
            showEcho({ event, kept, reads, appending, room }),
            keepPromise({ event, kept }),
            keepExternalItems(event),
          ],
          { concurrency: "unbounded" },
        );

        return echo;
      },
      (effect, event) =>
        effect.pipe(
          Effect.provide(context),
          Effect.catchAllCause((cause) =>
            Effect.logWarning("Could not decide a live echo", { callId: event.callId, cause }).pipe(
              Effect.as(Option.none<CallEchoWire>()),
            ),
          ),
        ),
    );

    const absentSeat = absentSeatHooks({
      absentReads,
      appending,
      context,
      reads,
      rememberingEnabled,
    });

    const onMinute = Effect.fn("calls.live.echoHooks.onMinute")(
      function* (options: OnLiveMinuteOptions) {
        const { call } = options;

        if (!(yield* liveEnabled(call))) return QUIET_MINUTE;

        const remembering = yield* rememberingEnabled(call);
        const text = minuteText(options);
        const confirmed = yield* Effect.if(remembering && text.length >= ECHO_MIN_WINDOW_CHARS, {
          onTrue: () =>
            reads.confirmEntities({
              nameForms: "all",
              organizationId: call.organizationId,
              teamId: call.teamId,
              text,
            }),
          onFalse: () => Effect.succeed(Array.empty<string>()),
        });
        const seat = remembering
          ? absentSeat.onMinute({ ...options, confirmed })
          : Effect.succeed(Array.empty<CallEchoWire>());
        const [absent, request, agenda, items] = yield* Effect.all(
          [
            seat,
            requestMinute({ ...options, appending }).pipe(
              Effect.catchAllCause((cause) =>
                Effect.logWarning("Could not check a request heard on a call", {
                  callId: call.callId,
                  cause,
                }).pipe(Effect.as(Option.none<CallEchoWire>())),
              ),
            ),
            agendaMinute({ ...options, reads, remembering }),
            Option.match(options.pass, {
              onNone: () => Effect.succeed(Array.empty<CallLiveItemWire>()),
              onSome: (pass) =>
                confirmMinuteItems({ call, nowMs: options.nowMs, items: pass.items, remembering }),
            }),
          ],
          { concurrency: "unbounded" },
        );

        return {
          echoes: [...absent, ...Option.toArray(request)],
          agenda,
          items,
        } satisfies LiveMinuteOutcome;
      },
      (effect, { call }) =>
        effect.pipe(
          Effect.provide(context),
          Effect.catchAllCause((cause) =>
            Effect.logWarning("Could not finish a live call minute", {
              callId: call.callId,
              cause,
            }).pipe(Effect.as(QUIET_MINUTE)),
          ),
        ),
    );

    return { onSegment, onMinute, onGuestJoined: absentSeat.onGuestJoined };
  }),
);
