import { Array, Duration, Option, pipe, Schema } from "effect";
import { type StatusPhase, StatusPhaseSchema, type StatusSet } from "#contract/index";

export const PHASES = StatusPhaseSchema.literals;

export const InferablePhaseSchema = Schema.Literal("discussing", "waiting", "agreed");

export const INFERABLE_PHASES = InferablePhaseSchema.literals;

export const QUIET_AFTER = Duration.days(5);

export const DEFAULT_STATUS_SET = {
  statuses: [
    { id: "discussing", label: "Discussing", phase: "discussing" },
    { id: "waiting", label: "Waiting on", phase: "waiting" },
    { id: "agreed", label: "Agreed", phase: "agreed" },
    { id: "decided", label: "Decided", phase: "decided" },
    { id: "doing", label: "Doing", phase: "doing" },
    { id: "done", label: "Done", phase: "done" },
    { id: "quiet", label: "Quiet", phase: "quiet" },
  ],
} as const satisfies StatusSet;

export const isInferablePhase = Schema.is(InferablePhaseSchema);

export const phaseOfStatus = (statusSet: StatusSet, statusId: string) =>
  pipe(
    Array.findFirst(statusSet.statuses, ({ id }) => id === statusId),
    Option.map(({ phase }) => phase),
  );

export const statusForPhase = (statusSet: StatusSet, phase: StatusPhase) =>
  pipe(
    Array.findFirst(statusSet.statuses, (status) => status.phase === phase),
    Option.map(({ id }) => id),
  );

export type InferablePhase = typeof InferablePhaseSchema.Type;
