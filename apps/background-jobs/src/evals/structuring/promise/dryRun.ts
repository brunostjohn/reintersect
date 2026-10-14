import type { ProviderRoute } from "#circleChat/route/types";
import type { PromiseExample, PromiseGold } from "#evals/structuring/promise/types";
import { Array, Console, Effect } from "effect";
import { PROMISE_MIN_CONFIDENCE, PROMISE_PROMPT_VERSION } from "#dmExtras/constants";
import { renderColumns } from "#evals/slack/grouping/columns";
import { CHARS_PER_TOKEN, REASONING_TOKENS } from "#evals/structuring/frontier/estimate";
import { PROMISE_SET_VERSION, promiseExamples } from "#evals/structuring/promise/examples";
import {
  labelledChangesOf,
  PROMISE_OUTPUT_OVERHEAD_TOKENS,
  PROMISE_OUTPUT_TOKENS_PER_TARGET,
  plannedPromiseCalls,
  promiseTargetsOf,
} from "#evals/structuring/promise/input";
import { PROMISE_SETS } from "#evals/structuring/promise/types";
import { loadEvalTaskRoute } from "#evals/structuring/routes";

const targetIdsOf = (example: PromiseExample) =>
  Array.map(promiseTargetsOf(example), ({ message }) => message.id);

const isShown = (targetIds: ReadonlyArray<string>) => (gold: PromiseGold) =>
  Array.some([gold.messageId, ...gold.alternateMessageIds], (anchor) =>
    Array.contains(targetIds, anchor),
  );

const sum = <A>(items: ReadonlyArray<A>, count: (item: A) => number) =>
  Array.reduce(items, 0, (total, item) => total + count(item));

const changesOf = (example: PromiseExample) =>
  Array.map(labelledChangesOf(example), ({ where, reachable }) => ({
    label: `${example.id} (${where})`,
    reachable,
  }));

export const promiseDryRun = (route: ProviderRoute) =>
  Array.map(PROMISE_SETS, (set) => {
    const examples = promiseExamples(set);
    const calls = plannedPromiseCalls({ examples, route, label: `promise ${set}` });
    const [unreachable, reachable] = Array.partition(
      Array.flatMap(examples, changesOf),
      (change) => change.reachable,
    );

    return {
      set,
      examples: examples.length,
      storedExamples: Array.filter(examples, ({ kind }) => kind === "stored").length,
      messages: sum(examples, ({ messages }) => messages.length),
      promises: sum(examples, ({ gold }) => gold.length),
      promisesShown: sum(
        examples,
        (example) => Array.filter(example.gold, isShown(targetIdsOf(example))).length,
      ),
      changes: unreachable.length + reachable.length,
      changesShown: reachable.length,
      unreachableChanges: Array.map(unreachable, ({ label }) => label),
      targets: sum(examples, (example) => targetIdsOf(example).length),
      modelCalls: calls.length,
      inputTokens: sum(calls, ({ prompt }) => Math.ceil(prompt.length / CHARS_PER_TOKEN)),
      outputTokens: sum(
        calls,
        ({ outputTokens, reasoning }) => outputTokens + REASONING_TOKENS[reasoning],
      ),
    };
  });

export type PromiseDryRunRow = ReturnType<typeof promiseDryRun>[number];

const unreachableLine = (rows: ReadonlyArray<PromiseDryRunRow>) => {
  const labels = Array.flatMap(rows, ({ unreachableChanges }) => unreachableChanges);

  return Array.isNonEmptyReadonlyArray(labels)
    ? `labelled changes the prefilter never sends, so the model gets no chance at them and they count as missed (${labels.length}): ${Array.join(labels, ", ")}`
    : "every labelled change reaches the model";
};

export const renderPromiseDryRun = (
  route: ProviderRoute,
  rows: ReadonlyArray<PromiseDryRunRow>,
) => [
  `structuring promise dry-run: labelled set ${PROMISE_SET_VERSION}, prompt ${PROMISE_PROMPT_VERSION}, ${route.model} at ${route.reasoning} reasoning, production confidence cut-off ${PROMISE_MIN_CONFIDENCE}`,
  ...renderColumns([
    [
      "set",
      "examples",
      "with a stored promise",
      "messages",
      "labelled promises",
      "promises shown to the model",
      "labelled changes",
      "changes shown to the model",
      "target messages",
      "model calls",
      "input tokens",
      "output tokens",
    ],
    ...Array.map(rows, (row) => [
      row.set,
      String(row.examples),
      String(row.storedExamples),
      String(row.messages),
      String(row.promises),
      String(row.promisesShown),
      String(row.changes),
      String(row.changesShown),
      String(row.targets),
      String(row.modelCalls),
      String(row.inputTokens),
      String(row.outputTokens),
    ]),
  ]),
  unreachableLine(rows),
  "an example makes one model call when the production prefilter sends at least one of its lines: a commitment, a change to an earlier promise, or a release; the rest make none, as in production",
  "labelled promises are the ones that should stand at the end; labelled changes are re-dates, rewords and closures of an earlier promise, stored or made in the same window. A change is shown to the model when the prefilter sends the line that makes it and offers the promise it changes",
  `input tokens are prompt characters / ${CHARS_PER_TOKEN}; output tokens allow ${PROMISE_OUTPUT_OVERHEAD_TOKENS} per call plus ${PROMISE_OUTPUT_TOKENS_PER_TARGET} per target message plus the reasoning allowance; a repair call, at most one per call, isn't counted`,
  "no model was called. For a priced estimate, run promise run --set=<set> without --allow-paid",
];

export const runPromiseDryRun = Effect.gen(function* () {
  const { primary } = yield* loadEvalTaskRoute("promise");

  yield* Console.log(Array.join(renderPromiseDryRun(primary, promiseDryRun(primary)), "\n"));
});
