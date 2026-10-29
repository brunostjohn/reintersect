import type { StoriesSuiteRunOptions } from "#evals/stories/commands/suiteArgs";
import type { StoriesCorpus } from "#evals/stories/corpus/types";
import type { StoryRunIdentity, StoryRunRoute } from "#evals/stories/runs/types";
import type { WriterFixture } from "#evals/stories/write/fixtures";
import { AiObservability } from "@reintersect/effect/services";
import { Array, Clock, DateTime, Effect, Option, Ref } from "effect";
import { generateStoriesCorpus, STORIES_CORPUS_VERSION } from "#evals/stories/corpus/generator";
import { storyJudgeIdentity, storyRunRoute } from "#evals/stories/routes/index";
import { finishStoryRun } from "#evals/stories/runs/finish";
import { gateStoryRun } from "#evals/stories/runs/paid";
import {
  makeStoryTaskLogRecorder,
  makeStoryUsageRecorder,
  NO_STORY_USAGE,
} from "#evals/stories/runs/recorder";
import { stageRoute, WRITER_STAGE } from "#evals/stories/runs/stages";
import {
  FAITHFULNESS_PROMPT_VERSION,
  faithfulnessSentences,
  judgeFaithfulness,
} from "#evals/stories/write/faithfulness";
import {
  WRITER_FIXTURE_VERSION,
  writerFixtures,
  writerPromptChars,
} from "#evals/stories/write/fixtures";
import { gateOverlapFixtures } from "#evals/stories/write/gateOverlapFixtures";
import { ORACLE_WRITER_MODEL, oracleWriterResult } from "#evals/stories/write/oracle";
import { writeReportLines, writeRunArtifact } from "#evals/stories/write/report";
import {
  judgeRichness,
  RICHNESS_PROMPT_VERSION,
  richnessInput,
} from "#evals/stories/write/richness";
import { scoreWriterPass } from "#evals/stories/write/score";
import { statusFixtures } from "#evals/stories/write/statusFixtures";
import {
  failOnVoiceChecks,
  voiceCheckLines,
  voiceWriterChecks,
} from "#evals/stories/write/voiceFixtures";
import { runWriterLoop } from "#stories/write/loop";
import { STORY_WRITER_PROMPT_VERSION } from "#stories/write/prompt";
import { makeStoryEvidenceRegistry } from "#stories/write/registry";

export interface PlannedWriterPass {
  readonly corpus: StoriesCorpus;
  readonly fixture: WriterFixture;
  readonly run: number;
}

export const plannedWriterPasses = (seeds: Array.NonEmptyReadonlyArray<number>, runs: number) => {
  const corpora = Array.map(seeds, (seed) => generateStoriesCorpus({ seed }));
  const planned = (corpus: StoriesCorpus, fixtures: ReadonlyArray<WriterFixture>) =>
    Array.flatMap(fixtures, (fixture) =>
      Array.makeBy(runs, (run): PlannedWriterPass => ({ corpus, fixture, run })),
    );

  return [
    ...Array.flatMap(corpora, (corpus) => planned(corpus, writerFixtures(corpus))),
    ...planned(Array.headNonEmpty(corpora), [...statusFixtures(), ...gateOverlapFixtures()]),
  ];
};

interface WriteIdentityOptions {
  readonly mode: StoryRunIdentity["mode"];
  readonly seeds: ReadonlyArray<number>;
  readonly runs: number;
  readonly route: StoryRunRoute;
  readonly judge: StoryRunIdentity["judge"];
}

const writeIdentity = ({ route, ...options }: WriteIdentityOptions): StoryRunIdentity => ({
  suite: "write",
  stage: "writer",
  corpusVersion: STORIES_CORPUS_VERSION,
  promptVersion: STORY_WRITER_PROMPT_VERSION,
  embeddingModel: null,
  harnessVersion: WRITER_FIXTURE_VERSION,
  ...route,
  ...options,
});

const createdStamp = Effect.map(Clock.currentTimeMillis, (millis) => ({
  createdAt: DateTime.formatIso(DateTime.unsafeMake(millis)),
  stamp: String(millis),
}));

export interface WriteDryRunOptions {
  readonly seeds: Array.NonEmptyReadonlyArray<number>;
}

export const writeDryRun = Effect.fn("evals.stories.write.dryRun")(function* ({
  seeds,
}: WriteDryRunOptions) {
  const { createdAt, stamp } = yield* createdStamp;

  const planned = plannedWriterPasses(seeds, 1);
  const voiceChecks = Array.flatMap(
    Array.dedupeWith(
      Array.map(planned, ({ corpus }) => corpus),
      (left, right) => left.seed === right.seed,
    ),
    voiceWriterChecks,
  );
  const passes = Array.map(planned, ({ corpus, fixture, run }) =>
    scoreWriterPass({
      corpus,
      fixture,
      run,
      result: oracleWriterResult(fixture),
      rows: [],
      tokens: NO_STORY_USAGE,
      judgement: Option.none(),
      richness: Option.none(),
      promptChars: writerPromptChars(fixture),
    }),
  );
  const artifact = writeRunArtifact({
    identity: writeIdentity({
      mode: "dryRun",
      seeds,
      runs: 1,
      route: { provider: "oracle", model: ORACLE_WRITER_MODEL, reasoning: "none" },
      judge: null,
    }),
    passes,
    createdAt,
  });

  const finished = yield* finishStoryRun({
    artifact,
    name: `dry-run-${stamp}`,
    lines: [
      "model-free: the oracle copies the newest evidence it is allowed to see into one sentence; production validation runs on it",
      ...writeReportLines(passes),
      ...voiceCheckLines(voiceChecks),
    ],
  });

  yield* failOnVoiceChecks(voiceChecks);

  return finished;
});

const runPlannedPass = Effect.fn("evals.stories.write.pass")(function* ({
  corpus,
  fixture,
  run,
}: PlannedWriterPass) {
  const log = yield* makeStoryTaskLogRecorder;
  const usage = yield* makeStoryUsageRecorder;
  const registry = yield* makeStoryEvidenceRegistry(fixture.built.ctx.evidence);
  const privateReads = yield* Ref.make(false);

  const result = yield* runWriterLoop({
    organizationId: corpus.organizationId,
    built: fixture.built,
    registry,
    readTools: {},
    privacy: false,
    privateReads,
  }).pipe(Effect.provideService(AiObservability, usage.observability), Effect.provide(log.layer));
  const rows = yield* log.drain;
  const tokens = yield* usage.drain;
  const sentences = faithfulnessSentences(result.outcome, result.ctx.evidence);
  const judgement = yield* Effect.transposeMapOption(
    Option.liftPredicate(sentences, Array.isNonEmptyArray),
    judgeFaithfulness,
  );
  const richness = yield* Effect.transposeMapOption(
    Option.liftPredicate(
      richnessInput({ outcome: result.outcome, ctx: result.ctx, labels: fixture.built.labels }),
      ({ written }) => Array.isNonEmptyReadonlyArray(written),
    ),
    judgeRichness,
  );

  return scoreWriterPass({
    corpus,
    fixture,
    run,
    result,
    rows,
    tokens,
    judgement,
    richness,
    promptChars: writerPromptChars(fixture),
  });
});

export const writeLiveRun = Effect.fn("evals.stories.write.live")(function* (
  options: StoriesSuiteRunOptions,
) {
  yield* gateStoryRun({
    stage: WRITER_STAGE,
    seeds: options.seeds,
    runs: options.runs,
    route: options.route,
    concurrency: options.concurrency,
    catalogPath: options.catalogPath,
  });

  const { createdAt, stamp } = yield* createdStamp;
  const staged = yield* stageRoute(WRITER_STAGE);
  const judge = yield* storyJudgeIdentity(
    `${FAITHFULNESS_PROMPT_VERSION}+richness-${RICHNESS_PROMPT_VERSION}`,
  );
  const route = storyRunRoute(staged.primary);

  const passes = yield* Effect.forEach(
    plannedWriterPasses(options.seeds, options.runs),
    runPlannedPass,
    { concurrency: options.concurrency },
  );
  const artifact = writeRunArtifact({
    identity: writeIdentity({
      mode: "live",
      seeds: options.seeds,
      runs: options.runs,
      route,
      judge,
    }),
    passes,
    createdAt,
  });

  return yield* finishStoryRun({
    artifact,
    name: `${route.model.replace(/[^a-z0-9.]+/gi, "-")}-${stamp}`,
    lines: writeReportLines(passes),
  });
});
