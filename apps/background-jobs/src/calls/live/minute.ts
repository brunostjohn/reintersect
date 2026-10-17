import type { CallHeadlineWire } from "@reintersect/effect/schema/callLive";
import type {
  AwayTracker,
  CircleMember,
  ListenerCall,
  LiveMinuteOutcome,
  MinutePass,
  OpenedListenSession,
  RoomSession,
} from "./types";
import { Array, Clock, Duration, Effect, Option, Ref, Schedule } from "effect";
import { quotableFinals } from "./agendaCheck";
import { LIVE_MINUTE, LIVE_MINUTE_HOOK_TIMEOUT } from "./constants";
import { withCallEventSpan } from "./eventSpan";
import { bestEffort, memberIdentitiesOf, publishAgenda, publishTopics } from "./fanout";
import { keepHeadline } from "./headline";
import { readHeadline } from "./headlineStore";
import { shareHookEchoes } from "./hookEchoes";
import { CallLiveHooks, QUIET_MINUTE } from "./hooks";
import { CALL_MINUTE_WINDOW_MS, runMinutePass } from "./minutePass";
import { listMomentsSince } from "./momentStore";
import { writeLiveTopics } from "./topicsStore";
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
  readonly roster: ReadonlyArray<CircleMember>;
  readonly away: AwayTracker;
  readonly offRecord: Effect.Effect<boolean>;
}

export const runLiveMinutes = Effect.fn("calls.live.minutes")(function* ({
  call,
  session,
  listen,
  roster,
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
  const unheardFrom = yield* Ref.make(listen.nextSeq);

  const shareAgenda = Effect.fn("calls.live.shareAgenda")(function* (
    agenda: LiveMinuteOutcome["agenda"],
  ) {
    if (Option.isNone(agenda)) return;

    const memberIdentities = yield* memberIdentitiesOf(session);

    yield* publishAgenda({ session, agenda: agenda.value, memberIdentities });
  }, bestEffort("Could not share the live agenda"));

  const shareTopics = Effect.fn("calls.live.shareTopics")(function* (
    pass: MinutePass,
    nowMs: number,
  ) {
    const written = yield* writeLiveTopics({
      callId: call.callId,
      topics: pass.topics,
      atMs: nowMs,
    });

    if (Option.isNone(written)) return;

    const memberIdentities = yield* memberIdentitiesOf(session);

    yield* publishTopics({ session, topics: written.value, memberIdentities });
  }, bestEffort("Could not share the live topics"));

  const minute = Effect.gen(function* () {
    const wallMs = yield* Clock.currentTimeMillis;
    const nowMs = wallMs - listen.timelineOriginMs;

    const segments = yield* readLiveWindow(call.callId, {
      sinceMs: nowMs - CALL_MINUTE_WINDOW_MS,
    }).pipe(orEmpty("Could not read the live window"));
    const present = yield* session.remoteIdentities;
    const awayNow = yield* away.snapshot.pipe(
      Effect.map(Array.filter(({ untilMs }) => untilMs > wallMs)),
    );
    const previous = yield* Ref.get(headline);
    const finals = quotableFinals(segments);
    const spoke = yield* Ref.modify(unheardFrom, (from) => [
      Array.some(finals, ({ seq }) => seq >= from),
      Array.reduce(finals, from, (next, { seq }) => Math.max(next, seq + 1)),
    ]);
    const pass = yield* Effect.if(spoke, {
      onTrue: () =>
        runMinutePass({
          call,
          segments,
          roster,
          present,
          away: awayNow,
          previousHeadline: Option.map(previous, ({ text }) => text),
        }),
      onFalse: () => Effect.succeed(Option.none<MinutePass>()),
    });
    const current = yield* Option.match(
      Option.flatMap(pass, (heard) => heard.headline),
      {
        onNone: () => Effect.succeed(previous),
        onSome: (text) => keepHeadline({ call, session, nowMs, text, previous }),
      },
    );

    yield* Ref.set(headline, current);
    yield* Option.match(pass, {
      onNone: () => Effect.void,
      onSome: (heard) => shareTopics(heard, nowMs),
    });

    const moments = yield* listMomentsSince({
      callId: call.callId,
      sinceMs: nowMs - MINUTE_MS,
    }).pipe(orEmpty("Could not read the live moments"));
    const outcome = yield* hooks
      .onMinute({
        call,
        nowMs,
        segments,
        moments,
        headline: Option.map(current, ({ text }) => text),
        pass,
        present,
        away: awayNow,
      })
      .pipe(
        Effect.timeout(LIVE_MINUTE_HOOK_TIMEOUT),
        Effect.catchAllCause((cause) =>
          Effect.logWarning("The live minute hook failed", cause).pipe(Effect.as(QUIET_MINUTE)),
        ),
      );

    yield* shareHookEchoes({ session, echoes: outcome.echoes });
    yield* shareAgenda(outcome.agenda);
  }).pipe(withCallEventSpan("calls.live.minute"));

  return yield* minute.pipe(
    Effect.unlessEffect(offRecord),
    Effect.catchAllCause((cause) => Effect.logWarning("A live minute failed", cause)),
    Effect.repeat(Schedule.spaced(LIVE_MINUTE)),
    Effect.zipRight(Effect.never),
  );
});
