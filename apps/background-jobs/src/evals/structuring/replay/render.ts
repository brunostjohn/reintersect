import type { SettledReplayScore, StatusReplayScore } from "#evals/structuring/replay/score";
import type { SettledPlan } from "#evals/structuring/replay/settled";
import type {
  ModelCall,
  SettledGate,
  SettledReplayResult,
  StatusReplayResult,
} from "#evals/structuring/replay/types";
import { Array, Option } from "effect";
import { renderColumns } from "#evals/slack/grouping/columns";

type Answered<A> = Extract<ModelCall<A>, { readonly _tag: "Answered" }>;

export const callCounts = <A>(calls: ReadonlyArray<ModelCall<A>>) => {
  const answered = Array.filter(calls, (call): call is Answered<A> => call._tag === "Answered");

  return {
    asked: Array.filter(calls, ({ _tag }) => _tag !== "NotAsked").length,
    notAsked: Array.filter(calls, ({ _tag }) => _tag === "NotAsked").length,
    answered: answered.length,
    failed: Array.filter(calls, ({ _tag }) => _tag === "Failed").length,
    repaired: Array.filter(answered, ({ repaired }) => repaired).length,
    invalid: Array.filter(answered, ({ valid }) => !valid).length,
    fallbacks: Array.filter(answered, ({ fallbackReason }) => fallbackReason !== null).length,
    unpriced: Array.filter(answered, ({ costUsd }) => costUsd === null).length,
    costUsd: Array.reduce(answered, 0, (sum, { costUsd }) => sum + (costUsd ?? 0)),
  };
};

export type CallCounts = ReturnType<typeof callCounts>;

const cell = (value: number) => value.toFixed(3);

const renderCalls = (counts: CallCounts) =>
  `model calls: ${counts.asked} rows asked, ${counts.answered} answered, ${counts.failed} failed, ${counts.repaired} repaired, ${counts.invalid} still invalid after repair, ${counts.fallbacks} served by the fallback route, $${counts.costUsd.toFixed(4)} provider cost (${counts.unpriced} unpriced)`;

export const settledRunCounts = (results: ReadonlyArray<SettledReplayResult>) => ({
  calls: callCounts(Array.map(results, ({ answer }) => answer)),
  triggerMoved: Array.filter(
    results,
    ({ trigger, logged }) => trigger !== null && trigger !== logged.trigger,
  ).length,
});

export const renderSettledAsks = (plans: ReadonlyArray<SettledPlan>) => {
  const asked = Array.filterMap(plans, ({ ask, row }) =>
    Option.map(ask, ({ trigger }) => trigger !== row.input.ask.trigger),
  );

  return `  settled ask under current rules: ${asked.length} of ${plans.length} labelled rows still asked, ${Array.filter(asked, (moved) => moved).length} on another trigger than the log; a row the rules no longer ask records nothing and makes no call`;
};

type SettledView = SettledReplayScore["all"];

type EventView = SettledView["gates"][number]["events"]["falsePositives"][number];

const gateName = (gate: SettledGate) =>
  gate === "reactions" ? "messages or reactions" : "messages only";

const eventLine = ({ postId, proposalId, rowIds, classes }: EventView) =>
  `    ${postId} / ${proposalId}: ${rowIds.length} rows (${Array.join(
    Array.map(classes, (label) => label ?? "unlabelled"),
    ", ",
  )})`;

const renderView = (title: string, view: SettledView) => [
  `${title}: ${view.labelled} rows (${view.positives} labelled Agreed)`,
  ...renderColumns([
    ["stage", "TP", "FP", "FN", "TN", "P", "R", "F1"],
    ...Array.map(view.stages, (stage) => [
      stage.stage,
      String(stage.truePositives),
      String(stage.falsePositives),
      String(stage.falseNegatives),
      String(stage.trueNegatives),
      cell(stage.precision),
      cell(stage.recall),
      cell(stage.f1),
    ]),
  ]),
  ...renderColumns([
    [
      "recorded by",
      "row TP",
      "row FP",
      "row P",
      "row R",
      "events",
      "event TP",
      "event P",
      "gold",
      "recalled",
      "event R",
    ],
    ...Array.map(view.gates, ({ gate, production, rows, events }) => [
      `${gateName(gate)}${production ? " (production)" : ""}`,
      String(rows.truePositives),
      String(rows.falsePositives),
      cell(rows.precision),
      cell(rows.recall),
      String(events.predicted),
      String(events.truePositives),
      cell(events.precision),
      String(events.gold),
      String(events.recalled),
      cell(events.recall),
    ]),
  ]),
  ...Array.flatMap(view.gates, ({ gate, events }) => [
    `  ${gateName(gate)}: false agreements (${events.falsePositives.length})`,
    ...Array.map(events.falsePositives, eventLine),
    `  ${gateName(gate)}: missed agreements (${events.misses.length})`,
    ...Array.map(events.misses, eventLine),
  ]),
];

const idsWithClass = (
  rows: ReadonlyArray<{ readonly id: string; readonly class: string | null }>,
) =>
  Array.join(
    Array.map(rows, (row) => `${row.id} (${row.class ?? "unlabelled"})`),
    ", ",
  );

export const renderSettledReplay = (
  results: ReadonlyArray<SettledReplayResult>,
  score: SettledReplayScore,
) => {
  const counts = settledRunCounts(results);

  return Array.join(
    [
      renderCalls(counts.calls),
      `settled ask under current rules: ${counts.calls.notAsked} rows no longer asked (recorded nothing, no call), ${counts.triggerMoved} asked on another trigger than the log`,
      "",
      ...renderView("all rows", score.all),
      "",
      ...renderView(`without the ${score.hardRows} hard rows`, score.nonHard),
      "",
      "stages (production gate): model = a proposal in the model's last answer passes the code gate; validated = the same on the answer that passed the checks (after repair); anchored = settledVerdict found an agreement the card could take; recorded = resolveCardStatus would record it. An event is a recorded proposal per post, repeated asks merged; it is right when, in the same post, its proposal is a labelled agreement's proposal or acceptance, or one of its acceptances is.",
      `recorded rows labelled not Agreed (${score.falsePositives.length}): ${idsWithClass(score.falsePositives)}`,
      `labelled Agreed rows not recorded (${score.falseNegatives.length}): ${idsWithClass(score.falseNegatives)}`,
    ],
    "\n",
  );
};

type Reading = StatusReplayScore["final"];

const renderReading = (title: string, reading: Reading) => [
  `${title}: phase accuracy ${cell(reading.phases.accuracy)} (${reading.phases.missing} with no reading), Waiting on people P ${cell(reading.waitingOn.precision)} R ${cell(reading.waitingOn.recall)}, done P ${cell(reading.done.precision)} R ${cell(reading.done.recall)} (${reading.done.truePositives + reading.done.falsePositives} predicted done)`,
  ...renderColumns([
    ["phase", "gold", "P", "R", "F1"],
    ...Array.map(reading.phases.perLabel, ({ label, support, precision, recall, f1 }) => [
      label,
      String(support),
      cell(precision),
      cell(recall),
      cell(f1),
    ]),
  ]),
  `misses (${reading.misses.length}): ${Array.join(
    Array.map(
      reading.misses,
      ({ id, label, predicted }) => `${id} ${label}->${predicted ?? "none"}`,
    ),
    ", ",
  )}`,
];

export const renderStatusReplay = (
  results: ReadonlyArray<StatusReplayResult>,
  score: StatusReplayScore,
) =>
  Array.join(
    [
      renderCalls(callCounts(Array.map(results, ({ answer }) => answer))),
      `status machine: ${Array.filter(results, ({ changed }) => changed).length} rows would change the card`,
      "",
      `metrics over ${score.labelled} labelled rows:`,
      ...renderReading("final (what the card would show)", score.final),
      ...renderReading(
        "model answer (its last status, before the rules and the status machine)",
        score.model,
      ),
    ],
    "\n",
  );
