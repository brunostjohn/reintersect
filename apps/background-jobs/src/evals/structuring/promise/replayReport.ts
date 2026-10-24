import type { PromiseCallRecord } from "#evals/structuring/promise/artifact";
import type {
  LoggedPromiseRow,
  PromiseVerdictLabel,
  StoredPromiseRow,
} from "#evals/structuring/promise/replaySchema";
import type {
  LabelledPromise,
  PromiseFateCounts,
  PromiseFateTable,
} from "#evals/structuring/promise/replayScore";
import type { DecodedFile, LabelledRows, LineFailure } from "#evals/structuring/replay/types";
import { Array, Option, Record } from "effect";
import { renderColumns } from "#evals/slack/grouping/columns";
import { CHARS_PER_TOKEN } from "#evals/structuring/frontier/estimate";
import { PROMISE_LABEL_VERDICTS } from "#evals/structuring/promise/replaySchema";
import { PROMISE_REPLAY_FATES } from "#evals/structuring/promise/replayScore";
import { latencySummary } from "#evals/structuring/shadowReportLabels";

const fileOf = <A>({ path, sha256, lines, rows, failures }: DecodedFile<A>) => ({
  path,
  sha256,
  lines,
  decoded: rows.length,
  failures,
});

export interface ReplayIntegrityOptions {
  readonly inputs: DecodedFile<LoggedPromiseRow>;
  readonly labels: DecodedFile<PromiseVerdictLabel>;
  readonly promises: DecodedFile<StoredPromiseRow>;
  readonly joined: LabelledRows<StoredPromiseRow, PromiseVerdictLabel>;
  readonly labelled: ReadonlyArray<LabelledPromise>;
  readonly rows: ReadonlyArray<LoggedPromiseRow>;
  readonly promptVersion: string;
}

export const replayIntegrityOf = ({
  inputs,
  labels,
  promises,
  joined,
  labelled,
  rows,
  promptVersion,
}: ReplayIntegrityOptions) => ({
  inputs: {
    ...fileOf(inputs),
    duplicateIds: Array.map(
      Array.filter(inputs.rows, (row, index) =>
        Array.some(Array.take(inputs.rows, index), ({ id }) => id === row.id),
      ),
      ({ id }) => id,
    ),
  },
  labels: {
    ...fileOf(labels),
    duplicateIds: joined.duplicateLabelIds,
    withoutPromise: joined.orphanLabels,
  },
  promises: {
    ...fileOf(promises),
    duplicateIds: joined.duplicateIds,
    unlabelled: joined.unlabelled,
  },
  labelled: labelled.length,
  readable: Array.filter(labelled, ({ readable }) => readable).length,
  unreadable: Array.filterMap(labelled, ({ promise, readable }) =>
    Option.liftPredicate(promise.id, () => !readable),
  ),
  withEarlierLines: Array.filter(labelled, ({ earlierLines }) => earlierLines.length > 0).length,
  replayed: rows.length,
  promptVersion,
  rowPromptVersions: Record.map(
    Array.groupBy(rows, ({ promptVersion: logged }) => logged),
    (group) => group.length,
  ),
});

export type PromiseReplayIntegrity = ReturnType<typeof replayIntegrityOf>;

const failureLine = ({ line, id, reason }: LineFailure) =>
  `    line ${line}${id === null ? "" : ` (${id})`}: ${reason}`;

const idList = (label: string, ids: ReadonlyArray<string>) =>
  Array.isNonEmptyReadonlyArray(ids) ? [`  ${label}: ${Array.join(ids, ", ")}`] : [];

const fileLine = (name: string, file: ReturnType<typeof fileOf>, extra: string) =>
  `  ${name} ${file.path} (sha256 ${file.sha256.slice(0, 12)}): ${file.lines} rows, ${file.decoded} decoded, ${file.failures.length} failed to decode${extra}`;

export const renderReplayIntegrity = (integrity: PromiseReplayIntegrity) => {
  const { inputs, labels, promises } = integrity;
  const versions = Record.toEntries(integrity.rowPromptVersions);

  return [
    "integrity:",
    fileLine("inputs", inputs, `, ${inputs.duplicateIds.length} duplicate ids (first kept)`),
    ...Array.map(inputs.failures, failureLine),
    fileLine("labels", labels, `, ${labels.withoutPromise.length} with no promise row`),
    ...Array.map(labels.failures, failureLine),
    ...idList("labels with no promise row", labels.withoutPromise),
    fileLine("promises", promises, `, ${promises.unlabelled} with no label`),
    ...Array.map(promises.failures, failureLine),
    `  labelled promises: ${integrity.labelled}; ${integrity.readable} stand on a line some logged call read and are scored, ${integrity.unreadable.length} not; ${integrity.withEarlierLines} also sat on an earlier line, found from the open promises later calls were offered`,
    ...idList("labelled promises no logged call read", integrity.unreadable),
    `  replayed: all ${integrity.replayed} decoded calls; prompt now ${integrity.promptVersion}, logged ${Array.join(
      Array.map(versions, ([version, count]) => `${version} x${count}`),
      ", ",
    )}`,
  ];
};

type PricedCall = Pick<
  PromiseCallRecord,
  "call" | "costUsd" | "promptChars" | "latencyMs" | "model"
>;

export const usageOf = (calls: ReadonlyArray<PricedCall>) => ({
  calls: calls.length,
  repairs: Array.filter(calls, ({ call }) => call === "repair").length,
  unpriced: Array.filter(calls, ({ costUsd }) => costUsd === null).length,
  costUsd: Array.reduce(calls, 0, (sum, { costUsd }) => sum + (costUsd ?? 0)),
  inputTokens: Array.reduce(
    calls,
    0,
    (sum, { promptChars }) => sum + Math.ceil(promptChars / CHARS_PER_TOKEN),
  ),
  latency: latencySummary(Array.map(calls, ({ latencyMs }) => latencyMs)),
  models: Array.dedupe(Array.map(calls, ({ model }) => model)),
});

export interface PromiseReplaySummary {
  readonly usage: ReturnType<typeof usageOf>;
  readonly failed: number;
  readonly unanswered: number;
  readonly parity: number;
  readonly logged: PromiseFateTable;
  readonly replayed: PromiseFateTable;
  readonly unlabelled: {
    readonly logged: number;
    readonly replayed: number;
    readonly newToReplay: number;
  };
}

const FATE_HEADER = ["labelled", "kept", "rewritten", "earlier line", "dropped", "closed later"];

const fateCells = (counts: PromiseFateCounts) => [
  String(counts.labelled),
  ...Array.map(PROMISE_REPLAY_FATES, (fate) => String(counts[fate])),
  String(counts.closedLater),
];

const fateRows = (title: string, table: PromiseFateTable) => [
  [title, ...FATE_HEADER],
  ...Array.filterMap(PROMISE_LABEL_VERDICTS, (verdict) =>
    Option.map(Record.get(table.byVerdict, verdict), (counts) => [
      `  ${verdict}`,
      ...fateCells(counts),
    ]),
  ),
];

const milliseconds = (value: number | null) => (value === null ? "-" : `${Math.round(value)} ms`);

export const renderReplaySummary = (summary: PromiseReplaySummary, replayed: number) => {
  const { usage, unlabelled } = summary;

  return [
    `usage: ${usage.calls} model calls (${usage.repairs} repairs, ${usage.unpriced} unpriced) to ${Array.join(usage.models, ", ") || "no model"}, $${usage.costUsd.toFixed(4)}, latency p50 ${milliseconds(usage.latency.p50Ms)} and p95 ${milliseconds(usage.latency.p95Ms)}, about ${usage.inputTokens} input tokens; ${summary.failed} calls failed, ${summary.unanswered} left with no usable answer after the repair pass`,
    `parity: ${summary.parity} of ${replayed} replayed calls settle exactly as the logged answer does at the production cut-off`,
    "labelled promises, across every call: kept means a promise on its own line with the same text, rewritten the same with new text, earlier line only on a line it sat on before a later revision, closed later a later call takes it back or releases it",
    ...renderColumns([
      ...fateRows("as logged", summary.logged),
      ...fateRows("replayed", summary.replayed),
    ]),
    "drop and vague classes, replayed:",
    ...renderColumns([
      ["  class", ...FATE_HEADER],
      ...Array.map(Record.toEntries(summary.replayed.byClass), ([key, counts]) => [
        `  ${key}`,
        ...fateCells(counts),
      ]),
    ]),
    `new promises on lines no labelled promise stands on: ${unlabelled.logged} as logged, ${unlabelled.replayed} replayed, ${unlabelled.newToReplay} of them not extracted as logged (listed with their text in unlabelled.jsonl only)`,
  ];
};
