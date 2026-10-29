import type { StoriesSuiteRunOptions } from "#evals/stories/commands/suiteArgs";
import type { StoryTrack } from "#evals/stories/longitudinal/replay";
import type { StoryGateRule, StoryRunIdentity, StoryRunRoute } from "#evals/stories/runs/types";
import { Array, Effect } from "effect";
import { generateStoriesCorpus, STORIES_CORPUS_VERSION } from "#evals/stories/corpus/generator";
import { LONGITUDINAL_ORACLE_MODEL } from "#evals/stories/longitudinal/oracle";
import {
  LONGITUDINAL_HARNESS_VERSION,
  runLongitudinalReplay,
} from "#evals/stories/longitudinal/replay";
import {
  LONGITUDINAL_INVARIANT_GATES,
  LONGITUDINAL_LIVE_GATES,
  longitudinalReportLines,
  longitudinalRunArtifact,
} from "#evals/stories/longitudinal/report";
import {
  liveLongitudinalStages,
  ORACLE_LONGITUDINAL_STAGES,
} from "#evals/stories/longitudinal/stages";
import { storyRunRoute } from "#evals/stories/routes/index";
import { createdStamp } from "#evals/stories/runs/artifacts";
import { finishStoryRun } from "#evals/stories/runs/finish";
import { gateStoryRun } from "#evals/stories/runs/paid";
import { makeStoryTaskLogRecorder } from "#evals/stories/runs/recorder";
import { LONGITUDINAL_WRITER_STAGE, stageRoute } from "#evals/stories/runs/stages";
import { STORY_DISTILL_PROMPT_VERSION } from "#stories/distill/prompt";
import { STORY_WRITER_PROMPT_VERSION } from "#stories/write/prompt";

export const LONGITUDINAL_PROMPT_VERSION = `${STORY_WRITER_PROMPT_VERSION}+distill.${STORY_DISTILL_PROMPT_VERSION}`;

interface LongitudinalIdentityOptions {
  readonly mode: StoryRunIdentity["mode"];
  readonly seeds: ReadonlyArray<number>;
  readonly runs: number;
  readonly route: StoryRunRoute;
}

const longitudinalIdentity = ({
  route,
  ...options
}: LongitudinalIdentityOptions): StoryRunIdentity => ({
  suite: "longitudinal",
  stage: "writer",
  corpusVersion: STORIES_CORPUS_VERSION,
  promptVersion: LONGITUDINAL_PROMPT_VERSION,
  judge: null,
  embeddingModel: null,
  harnessVersion: LONGITUDINAL_HARNESS_VERSION,
  ...route,
  ...options,
});

const plannedRuns = (seeds: ReadonlyArray<number>, runs: number) =>
  Array.flatMap(seeds, (seed) => Array.makeBy(runs, (run) => ({ seed, run })));

interface FinishOptions {
  readonly identity: StoryRunIdentity;
  readonly tracks: ReadonlyArray<StoryTrack>;
  readonly gates: ReadonlyArray<StoryGateRule>;
  readonly name: string;
  readonly lead: ReadonlyArray<string>;
}

const finishLongitudinal = Effect.fn("evals.stories.longitudinal.finish")(function* ({
  name,
  lead,
  ...options
}: FinishOptions) {
  const { createdAt } = yield* createdStamp;
  const artifact = longitudinalRunArtifact({ ...options, createdAt });

  return yield* finishStoryRun({
    artifact,
    name,
    lines: [...lead, ...longitudinalReportLines(options.tracks)],
  });
});

export interface LongitudinalDryRunOptions {
  readonly seeds: Array.NonEmptyReadonlyArray<number>;
}

export const longitudinalDryRun = Effect.fn("evals.stories.longitudinal.dryRun")(function* ({
  seeds,
}: LongitudinalDryRunOptions) {
  const { stamp } = yield* createdStamp;

  const tracks = yield* Effect.forEach(seeds, (seed) =>
    runLongitudinalReplay({
      stages: ORACLE_LONGITUDINAL_STAGES,
      corpus: generateStoriesCorpus({ seed }),
      run: 0,
    }),
  );

  return yield* finishLongitudinal({
    identity: longitudinalIdentity({
      mode: "dryRun",
      seeds,
      runs: 1,
      route: { provider: "oracle", model: LONGITUDINAL_ORACLE_MODEL, reasoning: "none" },
    }),
    tracks: Array.flatten(tracks),
    gates: LONGITUDINAL_INVARIANT_GATES,
    name: `dry-run-${stamp}`,
    lead: [
      "model-free: the oracle writes the newest evidence into Now and History and the oracle distill keeps each era's first entry; the injections, production validation, compile and the story-doc core run for real",
    ],
  });
});

export const longitudinalLiveRun = Effect.fn("evals.stories.longitudinal.live")(function* (
  options: StoriesSuiteRunOptions,
) {
  yield* gateStoryRun({
    stage: LONGITUDINAL_WRITER_STAGE,
    seeds: options.seeds,
    runs: options.runs,
    route: options.route,
    concurrency: options.concurrency,
    catalogPath: options.catalogPath,
  });

  const { stamp } = yield* createdStamp;
  const staged = yield* stageRoute(LONGITUDINAL_WRITER_STAGE);
  const route = storyRunRoute(staged.primary);

  const tracks = yield* Effect.forEach(
    plannedRuns(options.seeds, options.runs),
    ({ seed, run }) =>
      Effect.gen(function* () {
        const log = yield* makeStoryTaskLogRecorder;

        const corpus = generateStoriesCorpus({ seed });

        return yield* runLongitudinalReplay({
          stages: liveLongitudinalStages({
            organizationId: corpus.organizationId,
            drainLog: log.drain,
          }),
          corpus,
          run,
        }).pipe(Effect.provide(log.layer));
      }),
    { concurrency: options.concurrency },
  );
  const flat = Array.flatten(tracks);

  return yield* finishLongitudinal({
    identity: longitudinalIdentity({
      mode: "live",
      seeds: options.seeds,
      runs: options.runs,
      route,
    }),
    tracks: flat,
    gates: LONGITUDINAL_LIVE_GATES,
    name: `${route.model.replace(/[^a-z0-9.]+/gi, "-")}-${stamp}`,
    lead: [],
  });
});
