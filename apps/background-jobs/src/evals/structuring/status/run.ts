import type { ChatScript } from "@reintersect/chat-structuring/script";
import type { SnapshotRecord } from "#evals/structuring/status/rescore";
import type { StatusRow } from "#evals/structuring/status/score";
import type { CardReading } from "#evals/structuring/status/types";
import type { CardTaskRunOptions } from "#evals/structuring/types";
import { STRUCTURING_CONTRACT_VERSION } from "@reintersect/chat-structuring/contract";
import { CORPUS, CORPUS_VERSION } from "@reintersect/chat-structuring/corpus";
import { RULES_VERSION } from "@reintersect/chat-structuring/rules";
import { Array, Console, Effect, Option, Record } from "effect";
import { suiteDirectory, timestampedName, writeRunArtifact } from "#evals/structuring/artifacts";
import { rulesReadings } from "#evals/structuring/status/rules";
import { anchorCheckOf, renderStatusScore, scoreStatus } from "#evals/structuring/status/score";

export const STATUS_RESOLUTION = "production-stateful-2026-10-22.1";

const MISSES_SHOWN = 25;

export interface ConversationReadingsOptions {
  readonly script: ChatScript;
  readonly conversation: string;
  readonly readings: ReadonlyArray<number>;
}

export const statusRows = (
  readingsFor: (options: ConversationReadingsOptions) => ReadonlyArray<CardReading>,
) =>
  Array.flatMap(CORPUS, (script) => {
    const read = new Map(
      Array.flatMap(
        Record.toEntries(
          Array.groupBy(script.expectations.status, ({ conversation }) => conversation),
        ),
        ([conversation, expectations]) =>
          Array.map(
            readingsFor({
              script,
              conversation,
              readings: Array.map(expectations, ({ atMs }) => atMs),
            }),
            (reading) => [`${conversation}@${reading.atMs}`, reading] as const,
          ),
      ),
    );

    return Array.filterMap(
      script.expectations.status,
      ({ atMs, conversation, phase, waitingOn, why }) =>
        Option.map(
          Option.fromNullable(read.get(`${conversation}@${atMs}`)),
          (reading): StatusRow => ({
            scriptId: script.id,
            conversation,
            atMs,
            why,
            expected: { phase, waitingOn },
            predicted: { phase: reading.phase, waitingOn: reading.waitingOn },
            anchor: anchorCheckOf({
              script,
              conversation,
              expected: { phase, waitingOn },
              reading,
            }),
          }),
        ),
    );
  });

const people = (waitingOn: ReadonlyArray<string>) =>
  waitingOn.length === 0 ? "" : ` [${Array.join(waitingOn, ", ")}]`;

const missLine = ({ scriptId, conversation, atMs, why, expected, predicted }: StatusRow) =>
  `  ${scriptId}/${conversation} @${Math.round(atMs / 1000)}s: expected ${expected.phase}${people(expected.waitingOn)}, got ${predicted.phase}${people(predicted.waitingOn)} (${why})`;

export interface ReportStatusOptions {
  readonly options: CardTaskRunOptions;
  readonly system: string;
  readonly rows: ReadonlyArray<StatusRow>;
  readonly identity: Readonly<Record<string, unknown>>;
  readonly snapshots?: ReadonlyArray<SnapshotRecord>;
}

export const reportStatus = Effect.fn("evals.structuring.status.report")(function* ({
  options,
  system,
  rows,
  identity,
  snapshots,
}: ReportStatusOptions) {
  const score = scoreStatus(rows);
  const misses = Array.filter(
    rows,
    ({ expected, predicted }) =>
      expected.phase !== predicted.phase ||
      Array.join(expected.waitingOn, ",") !== Array.join(predicted.waitingOn, ","),
  );
  const name = yield* timestampedName(`status-${system}`);
  const directory = Option.getOrElse(options.out, () => `${suiteDirectory("status")}/${name}`);
  const artifact = yield* writeRunArtifact({
    directory,
    artifact: {
      mode: "structuring-status-run",
      identity: {
        system,
        corpus: CORPUS_VERSION,
        rules: RULES_VERSION,
        contract: STRUCTURING_CONTRACT_VERSION,
        ...identity,
      },
      score,
      rows,
      snapshots,
    },
  });

  yield* Console.log(
    Array.join(
      [
        renderStatusScore(`structuring status run (${system}, corpus ${CORPUS_VERSION})`, score),
        `misses (${misses.length}, first ${Math.min(MISSES_SHOWN, misses.length)}):`,
        ...Array.map(Array.take(misses, MISSES_SHOWN), missLine),
        `artifact ${artifact}`,
      ],
      "\n",
    ),
  );

  return score;
});

export const runStatusRules = (options: CardTaskRunOptions) =>
  reportStatus({
    options,
    system: "rules",
    rows: statusRows(rulesReadings),
    identity: { resolution: STATUS_RESOLUTION },
  });
