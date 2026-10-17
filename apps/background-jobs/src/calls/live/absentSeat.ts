import type { AgentMemory } from "@reintersect/agent-memory";
import type { PrismaService } from "@reintersect/database";
import type { CallEchoWire } from "@reintersect/effect/schema/callLive";
import type { AnalyticsService, RedisClientService } from "@reintersect/effect/services";
import type { Context } from "effect";
import type { CallScheduling } from "#calls/scheduling";
import type { AbsentReads, MemberTopics } from "./absentReads";
import type { EchoGateReads } from "./echoReads";
import type { EchoCall } from "./echoStore";
import type { AbsentMemberTopics } from "./nudgeGate";
import type { OnGuestJoinedOptions, OnLiveMinuteOptions } from "./types";
import { Array, Effect, HashSet, Option, pipe } from "effect";
import { safeText } from "#memory/callTurns";
import { absentMembers, seatedMemberIds } from "./absent";
import { ECHO_MIN_WINDOW_CHARS } from "./constants";
import { echoIdFor } from "./echoCopy";
import { keepShownEcho, listEchoes } from "./echoStore";
import { guestMemoryEcho } from "./guestMemory";
import { missingEcho } from "./missing";
import { sendNudges } from "./nudge";
import { decideNudges } from "./nudgeGate";

type AbsentSeatServices =
  | AgentMemory
  | AnalyticsService
  | CallScheduling
  | PrismaService
  | RedisClientService;

export interface AbsentSeatHooksOptions {
  readonly absentReads: AbsentReads;
  readonly appending: Effect.Semaphore;
  readonly context: Context.Context<AbsentSeatServices>;
  readonly reads: EchoGateReads;
  readonly rememberingEnabled: (call: EchoCall) => Effect.Effect<boolean>;
}

export interface AbsentSeatMinuteOptions extends OnLiveMinuteOptions {
  readonly confirmed: ReadonlyArray<string>;
}

const NO_TOPICS: Omit<MemberTopics, "memberId"> = { entities: [], ownerships: [] };

export const minuteText = ({ segments }: Pick<OnLiveMinuteOptions, "segments">) =>
  pipe(
    segments,
    Array.filter(({ final }) => final),
    Array.map(({ text }) => text),
    Array.join(" "),
    safeText,
  );

export const absentSeatHooks = ({
  absentReads,
  appending,
  context,
  reads,
  rememberingEnabled,
}: AbsentSeatHooksOptions) => {
  const heardMinute = Effect.fn("calls.live.absentSeat.minute")(function* (
    options: AbsentSeatMinuteOptions,
  ) {
    const { call, confirmed } = options;
    const { callId, organizationId, teamId } = call;
    const text = minuteText(options);

    if (text.length < ECHO_MIN_WINDOW_CHARS || confirmed.length === 0) {
      return Array.empty<CallEchoWire>();
    }

    const circle = yield* absentReads.circleMembers({
      organizationId,
      teamId,
      seated: seatedMemberIds(options),
    });
    const absent = absentMembers({ away: options.away, circle, present: options.present });

    if (absent.length === 0) return Array.empty<CallEchoWire>();

    const reach = yield* reads.memoryReach(teamId);
    const topics = yield* absentReads.topicsFor({
      call,
      memberIds: Array.map(absent, ({ memberId }) => memberId),
      reach,
      text,
    });
    const withTopics = Array.map(
      absent,
      (member): AbsentMemberTopics => ({
        ...member,
        ...pipe(
          Array.findFirst(topics, ({ memberId }) => memberId === member.memberId),
          Option.match({
            onNone: () => NO_TOPICS,
            onSome: ({ entities, ownerships }) => ({ entities, ownerships }),
          }),
        ),
      }),
    );
    const nudgeable = yield* absentReads.nudgeable({
      teamId,
      memberIds: Array.map(absent, ({ memberId }) => memberId),
    });
    const reachable = HashSet.fromIterable(nudgeable);
    const sent = yield* sendNudges({
      callId,
      nudges: decideNudges({
        absent: Array.filter(withTopics, ({ memberId }) => HashSet.has(reachable, memberId)),
        confirmed,
        headline: options.headline,
        moments: options.moments,
      }),
    });
    const echoes = yield* listEchoes(callId);
    const missing = yield* missingEcho({
      absent: withTopics,
      alreadyEchoed: HashSet.fromIterable(Array.map(echoes, ({ id }) => id)),
      callId,
      confirmed,
      nudged: HashSet.fromIterable(Array.map(sent, ({ memberId }) => memberId)),
      reads,
      teamId,
    });

    yield* Effect.forEach(Option.toArray(missing), (echo) =>
      keepShownEcho({ call, echo, appending }),
    );

    yield* Effect.annotateCurrentSpan({
      "calls.absent_seat.absent": absent.length,
      "calls.absent_seat.nudged": sent.length,
      "calls.absent_seat.missing": Option.isSome(missing),
    });

    return Option.toArray(missing);
  });

  const onMinute = Effect.fn("calls.live.absentSeat.onMinute")(
    function* (options: AbsentSeatMinuteOptions) {
      return yield* heardMinute(options);
    },
    (effect, { call }) =>
      effect.pipe(
        Effect.provide(context),
        Effect.catchAllCause((cause) =>
          Effect.logWarning("Could not check the absent seat for a call minute", {
            callId: call.callId,
            cause,
          }).pipe(Effect.as(Array.empty<CallEchoWire>())),
        ),
      ),
  );

  const onGuestJoined = Effect.fn("calls.live.absentSeat.onGuestJoined")(
    function* (options: OnGuestJoinedOptions) {
      const { call, participantId } = options;

      if (!(yield* rememberingEnabled(call))) return Option.none<CallEchoWire>();

      const id = echoIdFor({ callId: call.callId, kind: "guest", sourceId: participantId });
      const echoes = yield* listEchoes(call.callId);

      if (Array.some(echoes, (echo) => echo.id === id)) return Option.none<CallEchoWire>();

      const echo = yield* guestMemoryEcho({ ...options, reads });

      yield* Effect.forEach(Option.toArray(echo), (found) =>
        keepShownEcho({ call, echo: found, appending }),
      );

      return echo;
    },
    (effect, { call }) =>
      effect.pipe(
        Effect.provide(context),
        Effect.catchAllCause((cause) =>
          Effect.logWarning("Could not recall a guest who joined a call", {
            callId: call.callId,
            cause,
          }).pipe(Effect.as(Option.none<CallEchoWire>())),
        ),
      ),
  );

  return { onMinute, onGuestJoined };
};
