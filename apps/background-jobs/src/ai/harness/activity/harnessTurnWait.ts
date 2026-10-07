import type { AgentTurnWaitEndReason, AgentTurnWaitHoldKind } from "@reintersect/effect/services";
import type { HarnessTaskEventOf } from "./harnessTaskEvents";
import type { HarnessActivityContext, HarnessTurnWait } from "./types";
import { AnalyticsService } from "@reintersect/effect/services";
import { Array, Clock, Effect, Match, Option, Order, Ref } from "effect";

type HarnessWaitEvent = HarnessTaskEventOf<"HarnessWait">;

type Waiting = Extract<HarnessTurnWait, { readonly _tag: "Waiting" }>;

type WaitChange =
  | { readonly _tag: "Started"; readonly kinds: ReadonlyArray<AgentTurnWaitHoldKind> }
  | {
      readonly _tag: "Ended";
      readonly kinds: ReadonlyArray<AgentTurnWaitHoldKind>;
      readonly reason: AgentTurnWaitEndReason;
      readonly durationMs: number;
      readonly woke: boolean;
    };

type Advanced = readonly [Option.Option<WaitChange>, HarnessTurnWait];

export const IDLE_TURN_WAIT: HarnessTurnWait = { _tag: "Idle" };

const ENDED_TURN_WAIT: HarnessTurnWait = { _tag: "Ended" };

const holdKinds = (tasks: HarnessWaitEvent["tasks"]) =>
  Array.sort(Array.dedupe(Array.map(tasks, ({ kind }) => kind)), Order.string);

interface AdvanceTurnWaitOptions {
  readonly event: HarnessWaitEvent;
  readonly now: number;
}

interface EndWaitOptions {
  readonly reason: AgentTurnWaitEndReason;
  readonly now: number;
}

const endWait = (waiting: Waiting, { reason, now }: EndWaitOptions): Advanced => [
  Option.some({
    _tag: "Ended",
    kinds: waiting.kinds,
    reason,
    durationMs: now - waiting.startedAt,
    woke: waiting.woke,
  }),
  ENDED_TURN_WAIT,
];

const startWait = ({ event, now }: AdvanceTurnWaitOptions): Advanced => {
  const kinds = holdKinds(event.tasks);

  return [
    Option.some({ _tag: "Started", kinds }),
    { _tag: "Waiting", startedAt: now, kinds, woke: false },
  ];
};

const advanceWaiting = (waiting: Waiting, { event, now }: AdvanceTurnWaitOptions) =>
  Match.value(event.state).pipe(
    Match.withReturnType<Advanced>(),
    Match.when("waiting", () => [
      Option.none(),
      {
        ...waiting,
        kinds: Array.sort(Array.union(waiting.kinds, holdKinds(event.tasks)), Order.string),
      },
    ]),
    Match.when("resumed", () => [Option.none(), { ...waiting, woke: true }]),
    Match.when("done", () => endWait(waiting, { reason: event.reason ?? "ended", now })),
    Match.exhaustive,
  );

const advanceTurnWait = (options: AdvanceTurnWaitOptions) => (wait: HarnessTurnWait) =>
  Match.value(wait).pipe(
    Match.withReturnType<Advanced>(),
    Match.tag("Idle", () =>
      options.event.state === "waiting" ? startWait(options) : [Option.none(), wait],
    ),
    Match.tag("Waiting", (waiting) => advanceWaiting(waiting, options)),
    Match.tag("Ended", () => [Option.none(), wait]),
    Match.exhaustive,
  );

const interruptTurnWait =
  (now: number) =>
  (wait: HarnessTurnWait): Advanced =>
    wait._tag === "Waiting" ? endWait(wait, { reason: "interrupted", now }) : [Option.none(), wait];

const reportWaitChange = (context: HarnessActivityContext, change: WaitChange) =>
  Effect.gen(function* () {
    const analytics = yield* AnalyticsService;

    const { conversationId, streamId, agentKind, user } = context.options;
    const session = analytics.forSubject(user);
    const turn = { conversation_id: conversationId, stream_id: streamId, agent_kind: agentKind };

    yield* Match.value(change).pipe(
      Match.tag("Started", ({ kinds }) =>
        session.capture("agent_turn_wait_started", {
          ...turn,
          hold_kinds: kinds,
          $insert_id: `agent-turn-wait-started-${streamId}`,
        }),
      ),
      Match.tag("Ended", ({ kinds, reason, durationMs, woke }) =>
        Effect.logInfo("The agent stopped waiting for background work at the wait limit", {
          conversationId,
          holdKinds: kinds,
          durationMs,
        }).pipe(
          Effect.when(() => reason === "limit"),
          Effect.zipRight(
            session.capture("agent_turn_wait_ended", {
              ...turn,
              hold_kinds: kinds,
              reason,
              duration_ms: durationMs,
              woke,
              $insert_id: `agent-turn-wait-ended-${streamId}`,
            }),
          ),
        ),
      ),
      Match.exhaustive,
    );
  });

const changeTurnWait = (
  context: HarnessActivityContext,
  advance: (now: number) => (wait: HarnessTurnWait) => Advanced,
) =>
  Effect.gen(function* () {
    const now = yield* Clock.currentTimeMillis;
    const change = yield* Ref.modify(context.wait, advance(now));

    yield* Option.match(change, {
      onNone: () => Effect.void,
      onSome: (next) => reportWaitChange(context, next),
    });
  });

export const recordHarnessWait = (context: HarnessActivityContext, event: HarnessWaitEvent) =>
  changeTurnWait(context, (now) => advanceTurnWait({ event, now }));

export const endInterruptedHarnessWait = (context: HarnessActivityContext) =>
  changeTurnWait(context, interruptTurnWait);
