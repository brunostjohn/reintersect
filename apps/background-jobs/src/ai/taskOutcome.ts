import { Option } from "effect";

export type TaskOutcomeKind = "complete" | "failed";

export interface TaskOutcome {
  readonly kind: TaskOutcomeKind;
  readonly sentence: string;
}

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
