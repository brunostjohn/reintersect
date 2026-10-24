import type { SettledOutput, StatusOutput } from "@reintersect/chat-structuring/contract";
import type { CaseOutputs } from "#evals/structuring/frontier/statusRows";
import { StatusOutputSchema } from "@reintersect/chat-structuring/contract";
import { CORPUS_VERSION } from "@reintersect/chat-structuring/corpus";
import { Array, Console, Effect, Option, Schema } from "effect";
import { SettledAnswerSchema } from "#circleChat/prompts/cards";
import { readJsonFixture } from "#evals/corpus";
import { statusCases } from "#evals/structuring/frontier/statusCases";
import { predictedRows } from "#evals/structuring/frontier/statusRows";
import { renderStatusScore, scoreStatus } from "#evals/structuring/status/score";

export interface SnapshotRecord {
  readonly scriptId: string;
  readonly conversation: string;
  readonly atMs: number;
  readonly status: StatusOutput | null;
  readonly settled: SettledOutput | null;
}

const SnapshotRecordSchema = Schema.Struct({
  scriptId: Schema.String,
  conversation: Schema.String,
  atMs: Schema.Number,
  status: Schema.NullOr(StatusOutputSchema),
  settled: Schema.NullOr(SettledAnswerSchema),
});

const StatusRunArtifactSchema = Schema.Struct({
  mode: Schema.Literal("structuring-status-run"),
  identity: Schema.Struct({ corpus: Schema.String }),
  snapshots: Schema.Array(SnapshotRecordSchema),
});

const snapshotKey = ({
  scriptId,
  conversation,
  atMs,
}: Pick<SnapshotRecord, "scriptId" | "conversation" | "atMs">) =>
  `${scriptId}/${conversation}@${atMs}`;

export const snapshotRecordOf = ({ statusCase, status, settled }: CaseOutputs): SnapshotRecord => ({
  scriptId: statusCase.expected.scriptId,
  conversation: statusCase.expected.conversation,
  atMs: statusCase.expected.atMs,
  status: Option.getOrNull(status),
  settled: Option.getOrNull(settled),
});

export interface RescoreStatusOptions {
  readonly path: string;
}

export const rescoreStatusRun = Effect.fn("evals.structuring.status.rescore")(function* ({
  path,
}: RescoreStatusOptions) {
  const artifact = yield* readJsonFixture(path, StatusRunArtifactSchema);

  const recorded = new Map(
    Array.map(artifact.snapshots, (snapshot) => [snapshotKey(snapshot), snapshot] as const),
  );
  const outputs = Array.map(statusCases(), (statusCase): CaseOutputs => {
    const snapshot = Option.fromNullable(recorded.get(snapshotKey(statusCase.expected)));

    return {
      statusCase,
      status: Option.flatMap(snapshot, ({ status }) => Option.fromNullable(status)),
      settled: Option.flatMap(snapshot, ({ settled }) => Option.fromNullable(settled)),
    };
  });
  const { corpus } = artifact.identity;

  yield* Console.log(
    Array.join(
      [
        `structuring status rescore ${path}: corpus ${corpus}, ${recorded.size} recorded snapshots`,
        ...(corpus === CORPUS_VERSION
          ? []
          : [`warning: the run used corpus ${corpus}, the code now has ${CORPUS_VERSION}`]),
        renderStatusScore(
          "stateful replay of the recorded status and settled answers under the current code",
          scoreStatus(predictedRows(outputs)),
        ),
      ],
      "\n",
    ),
  );
});
