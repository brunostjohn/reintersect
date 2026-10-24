import type {
  DecodedFile,
  LabelledRows,
  LineFailure,
  ReplayOptions,
} from "#evals/structuring/replay/types";
import { Array, Console, Effect, Option, Record, Schema } from "effect";
import {
  suiteDirectory,
  timestampedName,
  writeJsonlFiles,
  writeRunArtifact,
} from "#evals/structuring/artifacts";

export class ReplayIntegrityError extends Schema.TaggedError<ReplayIntegrityError>()(
  "ReplayIntegrityError",
  { message: Schema.String },
) {}

const fileOf = <A>({ path, sha256, lines, rows, failures }: DecodedFile<A>) => ({
  path,
  sha256,
  lines,
  decoded: rows.length,
  failures,
});

export interface IntegrityOptions<R, L> {
  readonly inputs: DecodedFile<R>;
  readonly labels: DecodedFile<L>;
  readonly joined: LabelledRows<R, L>;
  readonly promptVersion: string;
  readonly rowPromptVersion: (row: R) => string;
}

export const integrityOf = <R, L>({
  inputs,
  labels,
  joined,
  promptVersion,
  rowPromptVersion,
}: IntegrityOptions<R, L>) => ({
  inputs: { ...fileOf(inputs), duplicateIds: joined.duplicateIds },
  labels: {
    ...fileOf(labels),
    duplicateIds: joined.duplicateLabelIds,
    orphanIds: joined.orphanLabels,
    onUndecodedRows: joined.labelsOnUndecodedRows,
  },
  labelled: joined.pairs.length,
  unlabelled: joined.unlabelled,
  promptVersion,
  rowPromptVersions: Record.map(
    Array.groupBy(
      Array.map(joined.pairs, ({ row }) => rowPromptVersion(row)),
      (version) => version,
    ),
    (group) => group.length,
  ),
});

export type ReplayIntegrity = ReturnType<typeof integrityOf>;

const failureLine = ({ line, id, reason }: LineFailure) =>
  `    line ${line}${id === null ? "" : ` (${id})`}: ${reason}`;

const idList = (label: string, ids: ReadonlyArray<string>) =>
  Array.isNonEmptyReadonlyArray(ids) ? [`  ${label}: ${Array.join(ids, ", ")}`] : [];

export const renderIntegrity = (integrity: ReplayIntegrity) => {
  const { inputs, labels } = integrity;
  const versions = Record.toEntries(integrity.rowPromptVersions);
  const stale = Array.filter(versions, ([version]) => version !== integrity.promptVersion);

  return [
    "integrity:",
    `  inputs ${inputs.path} (sha256 ${inputs.sha256.slice(0, 12)}): ${inputs.lines} rows, ${inputs.decoded} decoded, ${inputs.failures.length} failed to decode, ${inputs.duplicateIds.length} duplicate ids`,
    ...Array.map(inputs.failures, failureLine),
    ...idList("duplicate row ids (first kept)", inputs.duplicateIds),
    `  labels ${labels.path} (sha256 ${labels.sha256.slice(0, 12)}): ${labels.lines} rows, ${labels.decoded} decoded, ${labels.failures.length} failed to decode, ${labels.onUndecodedRows} on rows that failed to decode, ${labels.orphanIds.length} with no input row`,
    ...Array.map(labels.failures, failureLine),
    ...idList("duplicate label ids (last kept)", labels.duplicateIds),
    ...idList("labels with no input row", labels.orphanIds),
    `  scored: ${integrity.labelled} labelled rows replayed, ${integrity.unlabelled} decoded rows without a label not replayed`,
    `  prompt: current ${integrity.promptVersion}; logged ${Array.join(
      Array.map(versions, ([version, count]) => `${version} x${count}`),
      ", ",
    )}${Array.isNonEmptyReadonlyArray(stale) ? " (rows logged under another version are replayed on the current prompt)" : ""}`,
  ];
};

export const requireLabelled = (integrity: ReplayIntegrity) =>
  Effect.if(integrity.labelled === 0, {
    onTrue: () =>
      Effect.fail(
        new ReplayIntegrityError({
          message: "No decoded input row has a label, so there is nothing to replay or score.",
        }),
      ),
    onFalse: () => Effect.void,
  });

export interface WriteReplayOptions {
  readonly options: ReplayOptions;
  readonly artifact: unknown;
  readonly rows: ReadonlyArray<unknown>;
}

export const writeReplayArtifacts = Effect.fn("evals.structuring.replay.write")(function* ({
  options,
  artifact,
  rows,
}: WriteReplayOptions) {
  const directory = yield* Option.match(options.out, {
    onNone: () =>
      Effect.map(timestampedName(options.task), (name) => `${suiteDirectory("replay")}/${name}`),
    onSome: (chosen) => Effect.succeed(chosen),
  });

  const target = yield* writeRunArtifact({ directory, artifact });

  yield* writeJsonlFiles({ directory, files: [{ name: "rows.jsonl", rows }] });
  yield* Console.log(`artifacts: ${target} and rows.jsonl beside it`);
});
