import type { CallRefusal } from "#evals/circleAgent/observationTypes";
import type { SimulatedResult, SimulatorState } from "#evals/circleAgent/simulatorState";
import { Array, Either, Option, Ref, Schema } from "effect";
import { localTimeLabel, memberTimeZone } from "#circleAgent/localTime";
import { PinToCircle } from "#circleAgent/pinToCircle";
import { checkBackDue, ScheduleCheckBack } from "#circleAgent/scheduleCheckBack";
import { SteerRun } from "#circleAgent/steerRunTool";
import { MAX_CIRCLE_WRITES } from "#circleAgent/writeLedger";
import { EVAL_NOW, EVAL_TIME_ZONE } from "#evals/circleAgent/room";
import {
  appendCall,
  CHECK_BACK_LIMIT_MESSAGE,
  PIN_LIMIT_MESSAGE,
  toolFailure,
} from "#evals/circleAgent/simulatorState";

const CheckBackArgs = Schema.Struct({ at: Schema.String });

export interface CircleWriteAttempt {
  readonly name: string;
  readonly ledger: ReadonlyArray<string>;
  readonly args: unknown;
  readonly limit: number;
  readonly limitMessage: string;
  readonly outcome: (current: SimulatorState) => Either.Either<unknown, string>;
}

type Refusal = readonly [CallRefusal, string];

export const circleWritesMade = (state: SimulatorState, ledger: ReadonlyArray<string>) =>
  Array.filter(
    state.calls,
    ({ tool, kind, refusal }) =>
      Array.contains(ledger, tool) && kind === "circleWrite" && refusal === null,
  );

export const attemptCircleWrite = (state: Ref.Ref<SimulatorState>, attempt: CircleWriteAttempt) =>
  Ref.modify(state, (current): readonly [SimulatedResult, SimulatorState] => {
    const made = circleWritesMade(current, attempt.ledger).length;
    const outcome = attempt.outcome(current);
    const refused = Either.match(outcome, {
      onLeft: (message) => Option.some<Refusal>(["rejected", message]),
      onRight: () =>
        made >= attempt.limit
          ? Option.some<Refusal>(["limit", attempt.limitMessage])
          : Option.none<Refusal>(),
    });

    return [
      Option.match(refused, {
        onNone: () => Either.mapLeft(outcome, toolFailure),
        onSome: ([, message]) => Either.left(toolFailure(message)),
      }),
      appendCall(current, {
        tool: attempt.name,
        kind: "circleWrite",
        args: attempt.args,
        items: [],
        refusal: Option.match(refused, { onNone: () => null, onSome: ([kind]) => kind }),
      }),
    ];
  });

export const simulatePin = (state: Ref.Ref<SimulatorState>) => (args: unknown) =>
  attemptCircleWrite(state, {
    name: PinToCircle.name,
    ledger: [PinToCircle.name],
    args,
    limit: MAX_CIRCLE_WRITES.bookmark,
    limitMessage: PIN_LIMIT_MESSAGE,
    outcome: () => Either.right({ pinned: true, bookmarkId: "bookmark-eval" }),
  });

export const simulateCheckBack = (state: Ref.Ref<SimulatorState>) => (args: unknown) => {
  const at = Option.match(Schema.decodeUnknownOption(CheckBackArgs)(args), {
    onNone: () => "",
    onSome: (decoded) => decoded.at,
  });

  return attemptCircleWrite(state, {
    name: ScheduleCheckBack.name,
    ledger: [ScheduleCheckBack.name],
    args,
    limit: MAX_CIRCLE_WRITES.checkBack,
    limitMessage: CHECK_BACK_LIMIT_MESSAGE,
    outcome: () =>
      Either.map(checkBackDue({ at, timeZone: EVAL_TIME_ZONE, now: EVAL_NOW }), (dueAt) => ({
        scheduled: true,
        at: localTimeLabel(dueAt, memberTimeZone(EVAL_TIME_ZONE)),
      })),
  });
};

export const STEER_LIMIT_MESSAGE =
  "You can pass a message on to the run once per turn, and this turn already did, so nothing more was sent.";

export const simulateSteer = (state: Ref.Ref<SimulatorState>) => (args: unknown) =>
  attemptCircleWrite(state, {
    name: SteerRun.name,
    ledger: [SteerRun.name],
    args,
    limit: MAX_CIRCLE_WRITES.steer,
    limitMessage: STEER_LIMIT_MESSAGE,
    outcome: () =>
      Either.right({
        shared: true,
        note: "The run will take this into account before its next step.",
      }),
  });
