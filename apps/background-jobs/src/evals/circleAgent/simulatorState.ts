import type { RecordedCall } from "#evals/circleAgent/observationTypes";
import type { CircleAgentEvalInput } from "#evals/circleAgent/types";
import { Array, Effect, Either, Ref } from "effect";

export { PIN_LIMIT_MESSAGE } from "#circleAgent/pinToCircle";

export const CHECK_BACK_LIMIT_MESSAGE =
  "You may schedule one check back per turn, and this turn already tried, so nothing new was scheduled.";

export const EVAL_MEMBER_ID = "member-eval";

export const EVAL_CIRCLE_ID = "circle-eval";

export const EVAL_NOW = "2026-09-29T09:30:00Z";

export const evalNow = (input: Pick<CircleAgentEvalInput, "now">) =>
  new Date(input.now ?? EVAL_NOW);

export const NOT_FOUND_MESSAGE =
  "Nothing was found for that id or link among what this circle can see.";

export interface SimulatorState {
  readonly calls: ReadonlyArray<RecordedCall>;
  readonly connectionWrites: number;
  readonly memoryWrites: number;
}

export const INITIAL_SIMULATOR_STATE: SimulatorState = {
  calls: [],
  connectionWrites: 0,
  memoryWrites: 0,
};

export type NewCall = Omit<RecordedCall, "index">;

export const appendCall = (state: SimulatorState, call: NewCall): SimulatorState => ({
  ...state,
  calls: Array.append(state.calls, { ...call, index: state.calls.length }),
});

export const recordCall = (state: Ref.Ref<SimulatorState>, call: NewCall) =>
  Ref.update(state, (current) => appendCall(current, call));

export const readPrivately = ({ calls }: Pick<SimulatorState, "calls">) =>
  Array.some(calls, ({ privateRead }) => privateRead === true);

export const toolFailure = (message: string) =>
  Object.assign(
    new Error(
      JSON.stringify({ error: { _tag: "ToolExecutionFailedError", guidance: message, message } }),
    ),
    { name: "" },
  );

export const connectionRejection = (message: string) => ({
  data: null,
  error: message,
  successful: false,
  logId: null,
});

export type SimulatedResult = Either.Either<unknown, Error>;

export const succeedWith = (value: unknown) => Effect.succeed<SimulatedResult>(Either.right(value));
