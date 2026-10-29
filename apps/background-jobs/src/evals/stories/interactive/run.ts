import type { StoriesSuiteRunOptions } from "#evals/stories/commands/suiteArgs";
import type { InteractiveRequestReport } from "#evals/stories/interactive/outcome";
import type { StoryGateRule, StoryRunIdentity, StoryRunRoute } from "#evals/stories/runs/types";
import { Array, Effect } from "effect";
import { generateStoriesCorpus, STORIES_CORPUS_VERSION } from "#evals/stories/corpus/generator";
import { ADHERENCE_PROMPT_VERSION } from "#evals/stories/interactive/adherence";
import { INTERACTIVE_FIXTURE_VERSION } from "#evals/stories/interactive/fixtures";
import { runInteractiveReplay } from "#evals/stories/interactive/replay";
import {
  INTERACTIVE_INVARIANT_GATES,
  INTERACTIVE_LIVE_GATES,
  interactiveReportLines,
  interactiveRunArtifact,
} from "#evals/stories/interactive/report";
import {
  INTERACTIVE_ORACLE_MODEL,
  LIVE_INTERACTIVE_STAGES,
  ORACLE_INTERACTIVE_STAGES,
} from "#evals/stories/interactive/stages";
import { storyJudgeIdentity, storyRunRoute } from "#evals/stories/routes/index";
import { createdStamp } from "#evals/stories/runs/artifacts";
import { finishStoryRun } from "#evals/stories/runs/finish";
import { gateStoryRun } from "#evals/stories/runs/paid";
import { makeStoryTaskLogRecorder } from "#evals/stories/runs/recorder";
import { INTERACTIVE_STAGE, stageRoute } from "#evals/stories/runs/stages";
import { STORY_SEGMENT_PROMPT_VERSION } from "#stories/interactive/prompt";
import { STORY_STEER_PROMPT_VERSION } from "#stories/interactive/steerPrompt";

export const INTERACTIVE_PROMPT_VERSION = `${STORY_SEGMENT_PROMPT_VERSION}+steer.${STORY_STEER_PROMPT_VERSION}`;

interface InteractiveIdentityOptions {
  readonly mode: StoryRunIdentity["mode"];
  readonly seeds: ReadonlyArray<number>;
  readonly runs: number;
  readonly route: StoryRunRoute;
  readonly judge: StoryRunIdentity["judge"];
}

const interactiveIdentity = ({
  route,
  ...options
}: InteractiveIdentityOptions): StoryRunIdentity => ({
  suite: "interactive",
  stage: "interactive",
  corpusVersion: STORIES_CORPUS_VERSION,
  promptVersion: INTERACTIVE_PROMPT_VERSION,
  embeddingModel: null,
  harnessVersion: INTERACTIVE_FIXTURE_VERSION,
  ...route,
  ...options,
});

interface FinishInteractiveOptions {
  readonly identity: StoryRunIdentity;
  readonly reports: ReadonlyArray<InteractiveRequestReport>;
  readonly gates: ReadonlyArray<StoryGateRule>;
  readonly name: string;
  readonly lead: ReadonlyArray<string>;
}

const finishInteractive = Effect.fn("evals.stories.interactive.finish")(function* ({
  name,
  lead,
  ...options
}: FinishInteractiveOptions) {
  const { createdAt } = yield* createdStamp;
  const artifact = interactiveRunArtifact({ ...options, createdAt });

  return yield* finishStoryRun({
    artifact,
    name,
    lines: [...lead, ...interactiveReportLines(options.reports)],
  });
});

export interface InteractiveDryRunOptions {
  readonly seeds: Array.NonEmptyReadonlyArray<number>;
}

export const interactiveDryRun = Effect.fn("evals.stories.interactive.dryRun")(function* ({
  seeds,
}: InteractiveDryRunOptions) {
  const { stamp } = yield* createdStamp;

  const reports = yield* Effect.forEach(seeds, (seed) =>
    runInteractiveReplay({
      stages: ORACLE_INTERACTIVE_STAGES,
      corpus: generateStoriesCorpus({ seed }),
    }),
  );

  return yield* finishInteractive({
    identity: interactiveIdentity({
      mode: "dryRun",
      seeds,
      runs: 1,
      route: { provider: "oracle", model: INTERACTIVE_ORACLE_MODEL, reasoning: "none" },
      judge: null,
    }),
    reports: Array.flatten(reports),
    gates: INTERACTIVE_INVARIANT_GATES,
    name: `dry-run-${stamp}`,
    lead: [
      "model-free: the oracle writes the newest evidence as the /agent passage and rewrites a steered passage as itself; prompts, problem checks, rebuildSegments and the story-doc writes run for real",
    ],
  });
});

export const interactiveLiveRun = Effect.fn("evals.stories.interactive.live")(function* (
  options: StoriesSuiteRunOptions,
) {
  yield* gateStoryRun({
    stage: INTERACTIVE_STAGE,
    seeds: options.seeds,
    runs: options.runs,
    route: options.route,
    concurrency: options.concurrency,
    catalogPath: options.catalogPath,
  });

  const { stamp } = yield* createdStamp;
  const staged = yield* stageRoute(INTERACTIVE_STAGE);
  const judge = yield* storyJudgeIdentity(ADHERENCE_PROMPT_VERSION);
  const log = yield* makeStoryTaskLogRecorder;
  const route = storyRunRoute(staged.primary);

  const reports = yield* Effect.forEach(
    Array.flatMap(options.seeds, (seed) => Array.makeBy(options.runs, () => seed)),
    (seed) =>
      runInteractiveReplay({
        stages: LIVE_INTERACTIVE_STAGES,
        corpus: generateStoriesCorpus({ seed }),
      }),
    { concurrency: options.concurrency },
  ).pipe(Effect.provide(log.layer));

  return yield* finishInteractive({
    identity: interactiveIdentity({
      mode: "live",
      seeds: options.seeds,
      runs: options.runs,
      route,
      judge,
    }),
    reports: Array.flatten(reports),
    gates: INTERACTIVE_LIVE_GATES,
    name: `${route.model.replace(/[^a-z0-9.]+/gi, "-")}-${stamp}`,
    lead: [],
  });
});
