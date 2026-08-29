import type { AllParts, PartByType } from "$lib/components/agents/parts/types";
import { Array, Option, pipe } from "effect";

export type ProgressUpdatePart = PartByType<"tool-ReportProgress">;

export type TaskOutcomePart = PartByType<"tool-TaskComplete"> | PartByType<"tool-TaskFailed">;

export type TaskOutcomeKind = "complete" | "failed";

export interface TaskOutcome {
  readonly kind: TaskOutcomeKind;
  readonly sentence: string;
}

export const progressUpdateText = (part: ProgressUpdatePart) => part.input?.update?.trim() ?? "";

export const isProgressUpdatePart = (part: AllParts): part is ProgressUpdatePart =>
  part.type === "tool-ReportProgress" && progressUpdateText(part).length > 0;

export const taskOutcomeSentence = (part: TaskOutcomePart) =>
  (part.type === "tool-TaskComplete" ? part.input?.summary : part.input?.reason)?.trim() ?? "";

export const isTaskOutcomePart = (part: AllParts): part is TaskOutcomePart =>
  (part.type === "tool-TaskComplete" || part.type === "tool-TaskFailed") &&
  taskOutcomeSentence(part).length > 0;

export const toTaskOutcome = (part: TaskOutcomePart): TaskOutcome => ({
  kind: part.type === "tool-TaskComplete" ? "complete" : "failed",
  sentence: taskOutcomeSentence(part),
});

export const getTaskOutcome = (parts: readonly AllParts[] | undefined) =>
  pipe(
    Array.findLast(parts ?? [], isTaskOutcomePart),
    Option.map(toTaskOutcome),
    Option.getOrUndefined,
  );
