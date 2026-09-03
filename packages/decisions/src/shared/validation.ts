import type {
  Checked,
  DecisionValidationIssue,
  DecisionValidationIssueCode,
  DecisionValidationPath,
} from "./types";
import { Array, Effect, pipe, type Schema } from "effect";
import { DecisionValidationError } from "./validationError";

interface MakeDecisionValidationIssueOptions {
  readonly code: DecisionValidationIssueCode;
  readonly path: DecisionValidationPath;
  readonly message: string;
}

export const makeDecisionValidationIssue = (
  options: MakeDecisionValidationIssueOptions,
): DecisionValidationIssue => options;

export const checked = <A>(
  value: A,
  issues: readonly DecisionValidationIssue[] = [],
): Checked<A> => ({ value, issues });

export const finishChecked = <A>(result: Checked<A>) =>
  Array.isNonEmptyReadonlyArray(result.issues)
    ? Effect.fail(new DecisionValidationError({ issues: result.issues }))
    : Effect.succeed(result.value);

export const prefixDecisionValidationIssue = (
  issue: DecisionValidationIssue,
  prefix: DecisionValidationPath,
): DecisionValidationIssue => ({ ...issue, path: [...prefix, ...issue.path] });

export const formatDecisionValidationPath = (path: DecisionValidationPath) =>
  pipe(
    path,
    Array.map((segment, index) =>
      typeof segment === "number" ? `[${segment}]` : `${index === 0 ? "" : "."}${segment}`,
    ),
    Array.join(""),
  );

export const describeDecisionValidationIssue = (issue: DecisionValidationIssue) => {
  const path = formatDecisionValidationPath(issue.path);

  return path === "" ? issue.message : `${path}: ${issue.message}`;
};

export const describeDecisionValidationIssues = (issues: readonly DecisionValidationIssue[]) =>
  pipe(issues, Array.map(describeDecisionValidationIssue), Array.join("\n"));

export const dedupeDecisionValidationIssues = (issues: readonly DecisionValidationIssue[]) =>
  Array.dedupeWith(
    issues,
    (left, right) =>
      left.code === right.code &&
      left.message === right.message &&
      left.path.length === right.path.length &&
      Array.every(left.path, (segment, index) => segment === right.path[index]),
  );

export const decisionInvariantFilter =
  <A>(invariants: (value: A) => readonly DecisionValidationIssue[]) =>
  (value: A): readonly Schema.FilterIssue[] | undefined => {
    const issues = invariants(value);

    return issues.length === 0
      ? undefined
      : Array.map(issues, ({ path, message }) => ({ path, message }));
  };
