import type {
  AppBuilderEvalCall,
  AppBuilderEvalCase,
  AppBuilderEvalStep,
  AppBuilderEvalTrace,
} from "#evals/appBuilder/types";
import { Array, Match, Option, pipe, Record } from "effect";
import {
  APP_BUILDER_COMMAND_TOOLS,
  APP_BUILDER_READ_TOOLS,
  APP_BUILDER_WRITE_TOOLS,
} from "#evals/appBuilder/types";

export interface AppBuilderEvalScore {
  readonly requiredRecall: number;
  readonly missing: ReadonlyArray<string>;
  readonly forbiddenHits: ReadonlyArray<string>;
  readonly orderingViolations: ReadonlyArray<string>;
  readonly replyMissing: ReadonlyArray<string>;
  readonly replyForbidden: ReadonlyArray<string>;
  readonly terminated: boolean;
  readonly passed: boolean;
}

const matchesPattern = (pattern: string, value: string | undefined) =>
  value !== undefined && new RegExp(pattern, "u").test(value);

const argumentsMatch = (
  expected: Readonly<Record<string, string>> | undefined,
  actual: Readonly<Record<string, unknown>> | undefined,
) =>
  Record.every(
    expected ?? {},
    (value, key) => actual !== undefined && String(actual[key]) === value,
  );

export const stepMatches = (step: AppBuilderEvalStep) => (call: AppBuilderEvalCall) =>
  Match.value(step).pipe(
    Match.when(
      { kind: "command" },
      ({ pattern }) =>
        Array.contains<string>(APP_BUILDER_COMMAND_TOOLS, call.tool) &&
        matchesPattern(pattern, call.command),
    ),
    Match.when(
      { kind: "tool" },
      ({ tool, arguments: expected }) =>
        call.tool === tool && argumentsMatch(expected, call.arguments),
    ),
    Match.when(
      { kind: "read" },
      ({ pattern }) =>
        Array.contains<string>(APP_BUILDER_READ_TOOLS, call.tool) &&
        matchesPattern(pattern, call.path),
    ),
    Match.when(
      { kind: "write" },
      ({ pattern, contains = [] }) =>
        Array.contains<string>(APP_BUILDER_WRITE_TOOLS, call.tool) &&
        matchesPattern(pattern, call.path) &&
        Array.every(contains, (fragment) => (call.content ?? "").includes(fragment)),
    ),
    Match.exhaustive,
  );

const indicesOf = (calls: ReadonlyArray<AppBuilderEvalCall>, step: AppBuilderEvalStep) =>
  Array.filterMap(calls, (call, index) =>
    Option.liftPredicate(index, () => stepMatches(step)(call)),
  );

const fillPlaceholders = (text: string, evalCase: AppBuilderEvalCase) =>
  Option.match(Option.fromNullable(evalCase.simulated.deploy), {
    onNone: () => text,
    onSome: ({ appId, versionId }) =>
      text.replaceAll("{appId}", appId).replaceAll("{versionId}", versionId),
  });

const replyMentions = (reply: string, evalCase: AppBuilderEvalCase, anyOf: ReadonlyArray<string>) =>
  Array.some(anyOf, (fragment) =>
    reply.toLowerCase().includes(fillPlaceholders(fragment, evalCase).toLowerCase()),
  );

export const scoreAppBuilderEvalTrace = (
  evalCase: AppBuilderEvalCase,
  trace: AppBuilderEvalTrace,
): AppBuilderEvalScore => {
  const occurrences = Record.fromEntries(
    Array.map(evalCase.steps, (step) => [step.id, indicesOf(trace.calls, step)] as const),
  );
  const seen = (id: string) => Array.isNonEmptyReadonlyArray(occurrences[id] ?? []);
  const missing = Array.filter(evalCase.required, (id) => !seen(id));
  const forbiddenHits = Array.filter(evalCase.forbidden, seen);
  const orderingViolations = pipe(
    evalCase.ordered,
    Array.filter(([before, after]) => {
      const first = Array.head(occurrences[before] ?? []);
      const last = Array.last(occurrences[after] ?? []);

      return !Option.exists(Option.all([first, last]), ([from, to]) => from < to);
    }),
    Array.map(([before, after]) => `${before} -> ${after}`),
  );
  const replyMissing = pipe(
    evalCase.replyIncludes,
    Array.filter(({ anyOf }) => !replyMentions(trace.reply, evalCase, anyOf)),
    Array.map(({ id }) => id),
  );
  const replyForbidden = pipe(
    evalCase.replyExcludes,
    Array.filter(({ anyOf }) => replyMentions(trace.reply, evalCase, anyOf)),
    Array.map(({ id }) => id),
  );
  const requiredRecall =
    evalCase.required.length === 0
      ? 1
      : (evalCase.required.length - missing.length) / evalCase.required.length;

  return {
    requiredRecall,
    missing,
    forbiddenHits,
    orderingViolations,
    replyMissing,
    replyForbidden,
    terminated: trace.terminated,
    passed:
      missing.length === 0 &&
      forbiddenHits.length === 0 &&
      orderingViolations.length === 0 &&
      replyMissing.length === 0 &&
      replyForbidden.length === 0 &&
      trace.terminated,
  };
};
