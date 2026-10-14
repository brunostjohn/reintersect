import type { TuneScorerOptions } from "#evals/structuring/types";
import { FileSystem, Path } from "@effect/platform";
import {
  DEFAULT_SCORER_THRESHOLDS,
  DEFAULT_SCORER_WEIGHTS,
  SCORER_VERSION,
} from "@reintersect/chat-structuring/scorer";
import { Array, Clock, Console, DateTime, Effect, Option } from "effect";
import { suiteDirectory, timestampedName } from "#evals/structuring/artifacts";
import { CLOSED_LOOP_KNOBS, runClosedLoop } from "#evals/structuring/assign/closedLoop";
import { applyOverrides, weightDiff } from "#evals/structuring/assign/overrides";
import { IRC_CACHE_DIRECTORY, loadIrcScripts } from "#evals/structuring/irc/cache";
import { IRC_COMMIT } from "#evals/structuring/irc/manifest";

const NEUTRAL_SETTING = { similarity: 1, context: 1, retrieval: 1, newBias: 0, smalltalkBias: 0 };

const evenlySpaced = <A>(items: ReadonlyArray<A>, count: number) => {
  const take = Math.min(count, items.length);

  if (take <= 0) return [];

  return Array.filterMap(
    Array.dedupe(
      Array.map(Array.range(0, take - 1), (index) => Math.floor((index * items.length) / take)),
    ),
    (index) => Array.get(items, index),
  );
};

export const runClosedLoopTune = Effect.fn("evals.structuring.assign.closedLoopTune")(function* (
  options: TuneScorerOptions,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const startedAt = yield* Clock.currentTimeMillis;
  const dev = yield* loadIrcScripts(IRC_CACHE_DIRECTORY, "dev");
  const train = evenlySpaced(
    yield* loadIrcScripts(IRC_CACHE_DIRECTORY, "train"),
    options.trainFiles,
  );
  const scripts = [...train, ...dev];
  const messages = Array.reduce(scripts, 0, (sum, script) => sum + script.events.length);

  yield* Console.error(
    `closed loop: tuning on ${train.length} IRC train files + ${dev.length} dev files (${messages} messages), ${options.sweeps} sweeps`,
  );

  const result = yield* runClosedLoop({
    scripts,
    maxEscalation: options.maxEscalation,
    sweeps: options.sweeps,
  });
  const finishedAt = yield* Clock.currentTimeMillis;
  const tuned = applyOverrides(DEFAULT_SCORER_WEIGHTS, result.best.config.overrides);
  const diff = weightDiff(DEFAULT_SCORER_WEIGHTS, tuned);
  const createdAt = yield* DateTime.now;
  const name = yield* timestampedName("closed-loop");
  const artifactPath = Option.getOrElse(options.out, () =>
    path.join(suiteDirectory("tune"), `${name}.json`),
  );
  const artifact = {
    mode: "structuring-tune-scorer" as const,
    kind: "closed-loop",
    createdAt: DateTime.formatIso(createdAt),
    identity: {
      tunedOn: {
        corpus: `irc-ubuntu@${IRC_COMMIT.slice(0, 12)}`,
        train: Array.map(train, ({ id }) => id),
        dev: Array.map(dev, ({ id }) => id),
        messages,
      },
      scorerVersion: SCORER_VERSION,
      objective: "final exact-match F1 (singletons excluded), then Shen-F",
      constraints: { maxEscalation: options.maxEscalation, smalltalkPrecisionFloor: 0.9 },
      knobs: CLOSED_LOOP_KNOBS,
      sweeps: options.sweeps,
      evaluations: result.trace.length,
      elapsedSeconds: Math.round((finishedAt - startedAt) / 1000),
    },
    baseline: result.baseline.metrics,
    best: {
      setting: NEUTRAL_SETTING,
      thresholds: result.best.config.thresholds,
      overrides: result.best.config.overrides,
      metrics: result.best.metrics,
    },
    weightsDiff: diff,
    trace: result.trace,
  };

  yield* fileSystem.makeDirectory(path.dirname(artifactPath), { recursive: true });
  yield* fileSystem.writeFileString(artifactPath, JSON.stringify(artifact, null, 2));
  yield* Console.log(
    Array.join(
      [
        `structuring tune-scorer --closed-loop: ${result.trace.length} full simulations on IRC train sample + dev (${messages} messages) in ${artifact.identity.elapsedSeconds}s`,
        `baseline (weights.ts): EM-F1 ${result.baseline.metrics.exactMatchF1.toFixed(2)}, Shen-F ${result.baseline.metrics.shenF.toFixed(2)}, escalation ${result.baseline.metrics.escalation.toFixed(3)}`,
        `best:                  EM-F1 ${result.best.metrics.exactMatchF1.toFixed(2)}, Shen-F ${result.best.metrics.shenF.toFixed(2)}, escalation ${result.best.metrics.escalation.toFixed(3)}${result.best.metrics.feasible ? "" : " (infeasible)"}`,
        result.smalltalkGold === 0
          ? "small-talk precision floor not applied: the tuning set has no small talk"
          : `small-talk precision ${result.best.metrics.smalltalkPrecision.toFixed(3)}`,
        `thresholds: accept >= ${result.best.config.thresholds.accept}, margin >= ${result.best.config.thresholds.margin} (weights.ts: ${DEFAULT_SCORER_THRESHOLDS.accept}, ${DEFAULT_SCORER_THRESHOLDS.margin})`,
        "proposed weights.ts changes:",
        ...Array.match(diff, {
          onEmpty: () => ["  none, the defaults won"],
          onNonEmpty: (changes) =>
            Array.map(
              changes,
              ({ group, feature, before, after }) => `  ${group}.${feature}: ${before} -> ${after}`,
            ),
        }),
        `apply for a held-out run with: assign run ... --weights=${artifactPath}`,
        `artifact ${artifactPath}`,
      ],
      "\n",
    ),
  );

  return artifactPath;
});
