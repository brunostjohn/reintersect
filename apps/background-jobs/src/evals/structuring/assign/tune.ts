import type { TuneScorerOptions } from "#evals/structuring/types";
import { FileSystem, Path } from "@effect/platform";
import {
  SCORER_VERSION,
  TARGET_ACCEPTED_PRECISION,
  tuneScorer,
} from "@reintersect/chat-structuring/scorer";
import { teacherForcedExamples } from "@reintersect/chat-structuring/simulate";
import { Array, Console, DateTime, Effect, Option } from "effect";
import { renderColumns } from "#evals/slack/grouping/columns";
import { suiteDirectory, timestampedName } from "#evals/structuring/artifacts";
import { loadCorpus, offlineModels } from "#evals/structuring/assign/offline";

const cell = (value: number) => value.toFixed(3);

export const runTuneScorer = Effect.fn("evals.structuring.assign.tune")(function* (
  options: TuneScorerOptions,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const { scripts, version } = yield* loadCorpus(options);
  const { similarity, retrieve } = offlineModels(scripts);
  const examples = Array.flatMap(scripts, (script) =>
    teacherForcedExamples({ script, similarity, retrieve }),
  );
  const tuned = tuneScorer({ examples, maxEscalation: options.maxEscalation });
  const createdAt = yield* DateTime.now;
  const name = yield* timestampedName(options.corpus);
  const artifactPath = Option.getOrElse(options.out, () =>
    path.join(suiteDirectory("tune"), `${name}.json`),
  );
  const best = Option.getOrNull(
    Option.map(
      tuned.best,
      ({ setting, thresholds, acceptedPrecision, escalation, accepted, top1Accuracy }) => ({
        setting,
        thresholds,
        acceptedPrecision,
        escalation,
        accepted,
        top1Accuracy,
      }),
    ),
  );
  const artifact = {
    mode: "structuring-tune-scorer" as const,
    createdAt: DateTime.formatIso(createdAt),
    identity: {
      corpus: options.corpus,
      corpusVersion: version,
      scorerVersion: SCORER_VERSION,
      examples: examples.length,
      maxEscalation: tuned.maxEscalation,
      targetAcceptedPrecision: TARGET_ACCEPTED_PRECISION,
      evaluated: tuned.evaluated,
      feasible: tuned.feasible,
    },
    baseline: tuned.baseline,
    best,
  };

  yield* fileSystem.makeDirectory(path.dirname(artifactPath), { recursive: true });
  yield* fileSystem.writeFileString(artifactPath, JSON.stringify(artifact, null, 2));
  yield* Console.log(
    Array.join(
      [
        `structuring tune-scorer, ${options.corpus} ${version}, ${examples.length} teacher-forced tier-1 examples, ${tuned.evaluated} settings`,
        ...renderColumns([
          ["scorer", "accepted P", "escalation", "accepted", "top-1"],
          [
            "hand-set",
            cell(tuned.baseline.acceptedPrecision),
            cell(tuned.baseline.escalation),
            String(tuned.baseline.accepted),
            cell(tuned.baseline.top1Accuracy),
          ],
          ...Option.toArray(
            Option.map(tuned.best, (found) => [
              "best",
              cell(found.acceptedPrecision),
              cell(found.escalation),
              String(found.accepted),
              cell(found.top1Accuracy),
            ]),
          ),
        ]),
        tuned.feasible === 0
          ? `no setting keeps escalation <= ${tuned.maxEscalation}; best is the lowest-escalation setting`
          : `${tuned.feasible} settings keep escalation <= ${tuned.maxEscalation}`,
        ...Option.toArray(
          Option.map(
            Option.fromNullable(best),
            ({ setting, thresholds }) =>
              `best setting ${JSON.stringify(setting)}, accept >= ${thresholds.accept}, margin >= ${thresholds.margin}`,
          ),
        ),
        `target accepted precision >= ${TARGET_ACCEPTED_PRECISION}; apply with: assign run ... --weights=${artifactPath}`,
        `artifact ${artifactPath}`,
      ],
      "\n",
    ),
  );

  return artifactPath;
});
