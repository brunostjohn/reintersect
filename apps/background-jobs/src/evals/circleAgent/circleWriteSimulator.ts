import type { SimulatedResult, SimulatorState } from "#evals/circleAgent/simulatorState";
import type { CallRefusal } from "#evals/circleAgent/types";
import { Array, Either, Option, Ref, Schema } from "effect";
import { localTimeLabel, memberTimeZone } from "#circleAgent/localTime";
import { PinToCircle } from "#circleAgent/pinToCircle";
import { checkBackDue, ScheduleCheckBack } from "#circleAgent/scheduleCheckBack";
import { MAX_CIRCLE_WRITES } from "#circleAgent/writeLedger";
import { EVAL_NOW, EVAL_TIME_ZONE } from "#evals/circleAgent/room";
import {
  appendCall,
  CHECK_BACK_LIMIT_MESSAGE,
  PIN_LIMIT_MESSAGE,
  toolFailure,
} from "#evals/circleAgent/simulatorState";

const CheckBackArgs = Schema.Struct({ at: Schema.String });

interface CircleWriteAttempt {
  readonly name: string;
  readonly args: unknown;
  readonly limit: number;
  readonly limitMessage: string;
  readonly outcome: Either.Either<unknown, string>;
}

type Refusal = readonly [CallRefusal, string];

const attemptCircleWrite = (state: Ref.Ref<SimulatorState>, attempt: CircleWriteAttempt) =>
  Ref.modify(state, (current): readonly [SimulatedResult, SimulatorState] => {
    const made = Array.filter(
      current.calls,
      ({ tool, kind, refusal }) =>
        tool === attempt.name && kind === "circleWrite" && refusal === null,
    ).length;
    const refused = Either.match(attempt.outcome, {
      onLeft: (message) => Option.some<Refusal>(["rejected", message]),
      onRight: () =>
        made >= attempt.limit
          ? Option.some<Refusal>(["limit", attempt.limitMessage])
          : Option.none<Refusal>(),
    });

    return [
      Option.match(refused, {
        onNone: () => Either.mapLeft(attempt.outcome, toolFailure),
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
    args,
    limit: MAX_CIRCLE_WRITES.bookmark,
    limitMessage: PIN_LIMIT_MESSAGE,
    outcome: Either.right({ pinned: true, bookmarkId: "bookmark-eval" }),
  });

export const simulateCheckBack = (state: Ref.Ref<SimulatorState>) => (args: unknown) => {
  const at = Option.match(Schema.decodeUnknownOption(CheckBackArgs)(args), {
    onNone: () => "",
    onSome: (decoded) => decoded.at,
  });

  return attemptCircleWrite(state, {
    name: ScheduleCheckBack.name,
    args,
    limit: MAX_CIRCLE_WRITES.checkBack,
    limitMessage: CHECK_BACK_LIMIT_MESSAGE,
    outcome: Either.map(checkBackDue({ at, timeZone: EVAL_TIME_ZONE, now: EVAL_NOW }), (dueAt) => ({
      scheduled: true,
      at: localTimeLabel(dueAt, memberTimeZone(EVAL_TIME_ZONE)),
    })),
  });
};
