import type { CallHeadlineWire } from "@reintersect/effect/schema";
import type {
  AwayTracker,
  CircleMember,
  ListenerCall,
  LiveMinuteOutcome,
  OpenedListenSession,
  RoomSession,
} from "./types";
import { Array, Clock, Duration, Effect, Option, Ref, Schedule } from "effect";
import { HEADLINE_WINDOW_MS, LIVE_HOOK_TIMEOUT, LIVE_MINUTE } from "./constants";
import { bestEffort, memberIdentitiesOf, publishAgenda } from "./fanout";
import { refreshHeadline } from "./headline";
import { readHeadline } from "./headlineStore";
import { shareHookEchoes } from "./hookEchoes";
import { CallLiveHooks, QUIET_MINUTE } from "./hooks";
import { listMomentsSince } from "./momentStore";
import { readLiveWindow } from "./window";

const MINUTE_MS = Duration.toMillis(LIVE_MINUTE);

const orEmpty =
  (message: string) =>
  <A, E, R>(self: Effect.Effect<ReadonlyArray<A>, E, R>) =>
    self.pipe(
      Effect.catchAllCause((cause) =>
        Effect.logWarning(message, cause).pipe(Effect.as(Array.empty<A>())),
      ),
    );

export interface RunLiveMinutesOptions {
  readonly call: ListenerCall;
  readonly session: RoomSession;
  readonly listen: OpenedListenSession;
  readonly circleMembers: ReadonlyArray<CircleMember>;
  readonly away: AwayTracker;
  readonly offRecord: Effect.Effect<boolean>;
}

export const runLiveMinutes = Effect.fn("calls.live.minutes")(function* ({
  call,
  session,
  listen,
  circleMembers,
  away,
  offRecord,
}: RunLiveMinutesOptions) {
  const hooks = yield* CallLiveHooks;

  const stored = yield* readHeadline(call.callId).pipe(
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Could not read the live headline", cause).pipe(
        Effect.as(Option.none<CallHeadlineWire>()),
      ),
    ),
  );
  const headline = yield* Ref.make(stored);
  const names = Array.map(circleMembers, ({ firstName }) => firstName);

  const shareAgenda = Effect.fn("calls.live.shareAgenda")(function* (
    agenda: LiveMinuteOutcome["agenda"],
  ) {
    if (Option.isNone(agenda)) return;

    const memberIdentities = yield* memberIdentitiesOf(session);

    yield* publishAgenda({ session, agenda: agenda.value, memberIdentities });
  }, bestEffort("Could not share the live agenda"));

  const minute = Effect.fn("calls.live.minute")(function* () {
    const wallMs = yield* Clock.currentTimeMillis;
    const nowMs = wallMs - listen.timelineOriginMs;

    const segments = yield* readLiveWindow(call.callId, {
      sinceMs: nowMs - HEADLINE_WINDOW_MS,
    }).pipe(orEmpty("Could not read the live window"));
    const previous = yield* Ref.get(headline);
    const current = Array.some(segments, ({ endMs }) => endMs >= nowMs - MINUTE_MS)
      ? yield* refreshHeadline({ call, session, nowMs, segments, names, previous })
      : previous;

    yield* Ref.set(headline, current);

    const moments = yield* listMomentsSince({
      callId: call.callId,
      sinceMs: nowMs - MINUTE_MS,
    }).pipe(orEmpty("Could not read the live moments"));
    const present = yield* session.remoteIdentities;
    const awayNow = yield* away.snapshot.pipe(
      Effect.map(Array.filter(({ untilMs }) => untilMs > wallMs)),
    );
    const outcome = yield* hooks
      .onMinute({
        call,
        nowMs,
        segments,
        moments,
        headline: Option.map(current, ({ text }) => text),
        present,
        away: awayNow,
      })
      .pipe(
        Effect.timeout(LIVE_HOOK_TIMEOUT),
        Effect.catchAllCause((cause) =>
          Effect.logWarning("The live minute hook failed", cause).pipe(Effect.as(QUIET_MINUTE)),
        ),
      );

    yield* shareHookEchoes({ session, echoes: outcome.echoes });
    yield* shareAgenda(outcome.agenda);
  });

  return yield* minute().pipe(
    Effect.unlessEffect(offRecord),
    Effect.catchAllCause((cause) => Effect.logWarning("A live minute failed", cause)),
    Effect.repeat(Schedule.spaced(LIVE_MINUTE)),
    Effect.zipRight(Effect.never),
  );
});
