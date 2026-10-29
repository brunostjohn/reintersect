import type { StoriesSuiteRunOptions } from "#evals/stories/commands/suiteArgs";
import type { StoriesCorpus, UnitEmbeddings } from "#evals/stories/corpus/types";
import type { StoryRunIdentity, StoryRunRoute } from "#evals/stories/runs/types";
import type { ThemeEmbeddingReport, ThemeSeedReport } from "#evals/stories/themes/report";
import type { ThemeJudgeStage } from "#evals/stories/themes/types";
import type { LoadedStoryUnit } from "#stories/units/types";
import { Array, Clock, DateTime, Effect, Either, HashMap, Option, pipe, Record } from "effect";
import { generateStoriesCorpus, STORIES_CORPUS_VERSION } from "#evals/stories/corpus/generator";
import { corpusStoryUnits } from "#evals/stories/corpus/units";
import { storyRunRoute } from "#evals/stories/routes/index";
import { finishStoryRun } from "#evals/stories/runs/finish";
import { gateStoryRun } from "#evals/stories/runs/paid";
import { makeStoryTaskLogRecorder } from "#evals/stories/runs/recorder";
import { stageRoute, THEME_JUDGE_STAGE } from "#evals/stories/runs/stages";
import { corpusEmbeddings } from "#evals/stories/themes/embeddings";
import { liveThemeJudgeStage } from "#evals/stories/themes/liveJudge";
import { ORACLE_THEME_JUDGE_MODEL, oracleThemeJudgeStage } from "#evals/stories/themes/oracle";
import {
  DISMISSED_THEME_ID,
  runThemeReplay,
  THEME_REPLAY_HARNESS_VERSION,
} from "#evals/stories/themes/replay";
import {
  replaySummary,
  scanReplayTitles,
  themeReportLines,
  themeRunArtifact,
} from "#evals/stories/themes/report";
import { scoreThemeReplay } from "#evals/stories/themes/score";
import { leidenSweep } from "#evals/stories/themes/sweep";
import { STORY_DEDUPE_PROMPT_VERSION } from "#stories/themes/dedupePrompt";
import { STORY_THEME_PROMPT_VERSION } from "#stories/themes/judgePrompt";

const NO_EMBEDDINGS: UnitEmbeddings = HashMap.empty();

interface EvaluateThemeSeedOptions<E, R> {
  readonly corpus: StoriesCorpus;
  readonly units: ReadonlyArray<LoadedStoryUnit>;
  readonly run: number;
  readonly embeddings: UnitEmbeddings;
  readonly stage: ThemeJudgeStage<E, R>;
}

export const evaluateThemeSeed = Effect.fn("evals.stories.themes.seed")(function* <E, R>({
  corpus,
  units,
  run,
  embeddings,
  stage,
}: EvaluateThemeSeedOptions<E, R>) {
  const state = yield* runThemeReplay({ corpus, units, embeddings, stage });
  const metrics = yield* Either.match(
    scoreThemeReplay({ corpus, state, dismissedThemeId: DISMISSED_THEME_ID }),
    { onLeft: Effect.dieMessage, onRight: (scored) => Effect.succeed(scored) },
  );

  return {
    seed: corpus.seed,
    run,
    metrics,
    leaks: scanReplayTitles(corpus, state),
    calls: state.calls,
    checks: state.checks,
    ...replaySummary(corpus, state),
    sweep: run === 0 ? leidenSweep({ corpus, units, embeddings }) : null,
    embeddings: null,
    taskLog: null,
  } satisfies ThemeSeedReport;
});

interface ThemeIdentityOptions {
  readonly mode: StoryRunIdentity["mode"];
  readonly seeds: ReadonlyArray<number>;
  readonly runs: number;
  readonly route: StoryRunRoute;
  readonly embeddingModel: string | null;
}

const themeIdentity = ({ route, ...options }: ThemeIdentityOptions): StoryRunIdentity => ({
  suite: "themes",
  stage: "themeJudge",
  corpusVersion: STORIES_CORPUS_VERSION,
  promptVersion: `${STORY_THEME_PROMPT_VERSION}+dedupe.${STORY_DEDUPE_PROMPT_VERSION}`,
  judge: null,
  harnessVersion: THEME_REPLAY_HARNESS_VERSION,
  ...route,
  ...options,
});

const createdStamp = Effect.map(Clock.currentTimeMillis, (millis) => ({
  createdAt: DateTime.formatIso(DateTime.unsafeMake(millis)),
  stamp: String(millis),
}));

export interface ThemesDryRunOptions {
  readonly seeds: Array.NonEmptyReadonlyArray<number>;
}

export const themesDryRun = Effect.fn("evals.stories.themes.dryRun")(function* ({
  seeds,
}: ThemesDryRunOptions) {
  const { createdAt, stamp } = yield* createdStamp;

  const reports = yield* Effect.forEach(seeds, (seed) => {
    const corpus = generateStoriesCorpus({ seed });

    return evaluateThemeSeed({
      corpus,
      units: corpusStoryUnits(corpus),
      run: 0,
      embeddings: NO_EMBEDDINGS,
      stage: oracleThemeJudgeStage(corpus),
    });
  });
  const artifact = themeRunArtifact({
    identity: themeIdentity({
      mode: "dryRun",
      seeds,
      runs: 1,
      route: { provider: "oracle", model: ORACLE_THEME_JUDGE_MODEL, reasoning: "none" },
      embeddingModel: null,
    }),
    reports,
    createdAt,
  });

  return yield* finishStoryRun({
    artifact,
    name: `dry-run-${stamp}`,
    lines: [
      "model-free: gold-oracle theme judge, no embeddings (no kNN edges, no promotions possible)",
      ...themeReportLines(reports),
    ],
  });
});

const taskLogCounts = (outcomes: ReadonlyArray<{ readonly outcome: string }>) =>
  pipe(
    Array.groupBy(outcomes, ({ outcome }) => outcome),
    Record.map((rows) => rows.length),
  );

interface LiveThemeRunOptions {
  readonly seed: number;
  readonly run: number;
}

const liveThemeRun = Effect.fn("evals.stories.themes.liveRun")(function* ({
  seed,
  run,
}: LiveThemeRunOptions) {
  const log = yield* makeStoryTaskLogRecorder;

  const corpus = generateStoriesCorpus({ seed });
  const units = corpusStoryUnits(corpus);
  const embedded = yield* corpusEmbeddings({ corpus, units });

  const report = yield* evaluateThemeSeed({
    corpus,
    units,
    run,
    embeddings: embedded.embeddings,
    stage: liveThemeJudgeStage,
  }).pipe(Effect.provide(log.layer));
  const rows = yield* log.drain;

  return {
    ...report,
    embeddings: {
      model: embedded.model,
      cached: embedded.cached,
      costUsd: embedded.costUsd,
    } satisfies ThemeEmbeddingReport,
    taskLog: taskLogCounts(rows),
  } satisfies ThemeSeedReport;
});

export const themesLiveRun = Effect.fn("evals.stories.themes.live")(function* (
  options: StoriesSuiteRunOptions,
) {
  yield* gateStoryRun({
    stage: THEME_JUDGE_STAGE,
    seeds: options.seeds,
    runs: options.runs,
    route: options.route,
    concurrency: options.concurrency,
    catalogPath: options.catalogPath,
  });

  const { createdAt, stamp } = yield* createdStamp;
  const staged = yield* stageRoute(THEME_JUDGE_STAGE);
  const route = storyRunRoute(staged.primary);

  const perSeed = yield* Effect.forEach(
    options.seeds,
    (seed) =>
      Effect.forEach(
        Array.makeBy(options.runs, (run) => ({ seed, run })),
        liveThemeRun,
      ),
    { concurrency: options.concurrency },
  );
  const reports = Array.flatten(perSeed);
  const artifact = themeRunArtifact({
    identity: themeIdentity({
      mode: "live",
      seeds: options.seeds,
      runs: options.runs,
      route,
      embeddingModel: Option.getOrNull(
        Option.flatMap(Array.head(reports), ({ embeddings }) =>
          Option.fromNullable(embeddings?.model),
        ),
      ),
    }),
    reports,
    createdAt,
  });

  return yield* finishStoryRun({
    artifact,
    name: `${route.model.replace(/[^a-z0-9.]+/gi, "-")}-${stamp}`,
    lines: themeReportLines(reports),
  });
});
