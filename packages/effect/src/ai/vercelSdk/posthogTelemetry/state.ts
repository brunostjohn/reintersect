import type { ModelCallInput, OpenModelCall, TelemetryState } from "./types";
import { Array, HashMap, Option } from "effect";

export const initialTelemetryState: TelemetryState = {
  step: 0,
  open: Option.none(),
  lastInput: [],
  lastGenerationSpanId: Option.none(),
  toolParents: HashMap.empty(),
};

export const startStep = (state: TelemetryState, step: number): TelemetryState => ({
  ...state,
  step,
});

export const openModelCall = (state: TelemetryState, call: ModelCallInput): TelemetryState =>
  Option.match(state.open, {
    onNone: () => ({
      ...state,
      lastInput: call.input,
      open: Option.some({ ...call, step: state.step, providerRetries: 0 }),
    }),
    onSome: (open) => ({
      ...state,
      open: Option.some({ ...open, providerRetries: open.providerRetries + 1 }),
    }),
  });

export const closeModelCall = (
  state: TelemetryState,
): readonly [Option.Option<OpenModelCall>, TelemetryState] => [
  state.open,
  { ...state, open: Option.none() },
];

export const finishModelCall = (
  state: TelemetryState,
  toolCallIds: ReadonlyArray<string>,
): readonly [Option.Option<OpenModelCall>, TelemetryState] =>
  Option.match(state.open, {
    onNone: () => [Option.none(), state] as const,
    onSome: (open) =>
      [
        Option.some(open),
        {
          ...state,
          open: Option.none(),
          lastGenerationSpanId: Option.some(open.spanId),
          toolParents: Array.reduce(toolCallIds, state.toolParents, (parents, toolCallId) =>
            HashMap.set(parents, toolCallId, open.spanId),
          ),
        },
      ] as const,
  });

export const takeToolParent = (
  state: TelemetryState,
  toolCallId: string,
): readonly [Option.Option<string>, TelemetryState] => [
  Option.orElse(HashMap.get(state.toolParents, toolCallId), () => state.lastGenerationSpanId),
  { ...state, toolParents: HashMap.remove(state.toolParents, toolCallId) },
];
