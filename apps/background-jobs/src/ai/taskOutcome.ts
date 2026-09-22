import type { AgentUIMessage } from "#exports/ai/index";
import { Array, Match, Option } from "effect";

type AgentUIMessagePart = AgentUIMessage["parts"][number];

export type TaskOutcomePart = Exclude<
  Extract<AgentUIMessagePart, { type: "tool-TaskComplete" | "tool-TaskFailed" }>,
  { state: "input-streaming" }
>;

export type TaskOutcomeKind = "complete" | "failed";

export interface TaskOutcome {
  readonly kind: TaskOutcomeKind;
  readonly sentence: string;
}

export const isTaskOutcomePart = (part: AgentUIMessagePart): part is TaskOutcomePart =>
  (part.type === "tool-TaskComplete" || part.type === "tool-TaskFailed") &&
  "state" in part &&
  part.state !== "input-streaming";

const toTaskOutcome = (part: TaskOutcomePart) =>
  Match.value(part).pipe(
    Match.when({ type: "tool-TaskComplete" }, ({ input }) => ({
      kind: "complete" as const,
      sentence: input?.summary ?? "",
    })),
    Match.when({ type: "tool-TaskFailed" }, ({ input }) => ({
      kind: "failed" as const,
      sentence: input?.reason ?? "",
    })),
    Match.exhaustive,
  ) satisfies TaskOutcome;

export const getTaskOutcome = (message: AgentUIMessage | undefined) =>
  Option.fromNullable(message).pipe(
    Option.flatMap(({ parts }) => Array.findLast(parts, isTaskOutcomePart)),
    Option.map(toTaskOutcome),
    Option.filter(({ sentence }) => sentence.trim().length > 0),
  );

export type DeclarationNudgeResult = "declared" | "undeclared";

export const recordedTaskOutcome = (
  taskOutcome: Option.Option<TaskOutcome>,
  nudge: Option.Option<DeclarationNudgeResult>,
) =>
  Option.match(taskOutcome, {
    onNone: () => ({
      outcome: Option.isSome(nudge)
        ? ("undeclared_after_nudge" as const)
        : ("no_declaration" as const),
      declared_after_nudge: false,
    }),
    onSome: ({ kind }) => ({
      outcome: kind,
      declared_after_nudge: Option.contains(nudge, "declared"),
    }),
  });
