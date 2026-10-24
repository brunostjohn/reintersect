import { Schema } from "effect";

export const CircleAgentRoutineRunPayload = Schema.Struct({
  routineId: Schema.String,
  plannedAt: Schema.Number,
});

export type CircleAgentRoutineRunPayload = typeof CircleAgentRoutineRunPayload.Type;

export type RoutineFiredOutcome = "posted" | "missed" | "paused" | "unavailable";

export interface RoutineTiming {
  readonly plannedAt: number;
  readonly now: number;
}
