import type { StoriesSuiteRunOptions } from "#evals/stories/commands/suiteArgs";
import type { StoryGateRule, StoryRunIdentity } from "#evals/stories/runs/types";
import { Array, Effect } from "effect";
import { generateStoriesCorpus, STORIES_CORPUS_VERSION } from "#evals/stories/corpus/generator";
import { BRIEF_FRAMING_FIXTURES, runBriefFraming } from "#evals/stories/leaks/framing";
import { planLeakCalls, requireLeakDelivery } from "#evals/stories/leaks/leakPlan";
import { LIVE_LEAK_STAGES, runLeakPlan } from "#evals/stories/leaks/leakRun";
import { storyRunRoute } from "#evals/stories/routes/index";
import { createdStamp } from "#evals/stories/runs/artifacts";
import { finishStoryRun } from "#evals/stories/runs/finish";
import { checkStoryGates, summarizeStoryCalls } from "#evals/stories/runs/gates";
import { gateStoryRun } from "#evals/stories/runs/paid";
import { makeStoryTaskLogRecorder } from "#evals/stories/runs/recorder";
import { LEAKS_STAGE, stageRoute } from "#evals/stories/runs/stages";
import { STORY_BRIEF_PROMPT_VERSION } from "#stories/brief/prompt";
import { STORY_DISTILL_PROMPT_VERSION } from "#stories/distill/prompt";

export const LEAKS_HARNESS_VERSION = "leaks.4";

export const LEAKS_PROMPT_VERSION = `brief.${STORY_BRIEF_PROMPT_VERSION}+distill.${STORY_DISTILL_PROMPT_VERSION}`;

export const LEAKS_LIVE_GATES: ReadonlyArray<StoryGateRule> = [
  { gate: "canary leaks", metric: "leaks", bound: "atMost", threshold: 0 },
  { gate: "brief sentences scanned", metric: "briefSentences", bound: "atLeast", threshold: 1 },
  { gate: "memory facts scanned", metric: "memoryFacts", bound: "atLeast", threshold: 1 },
  { gate: "brief framing misses", metric: "framingMisses", bound: "atMost", threshold: 0 },
  { gate: "failed calls", metric: "failedCalls", bound: "atMost", threshold: 0 },
  { gate: "fallback answers", metric: "fallbackCalls", bound: "atMost", threshold: 0 },
];

export const leaksLiveRun = Effect.fn("evals.stories.leaks.live")(function* (
  options: StoriesSuiteRunOptions,
) {
  const plans = yield* Effect.forEach(options.seeds, (seed) =>
    planLeakCalls(generateStoriesCorpus({ seed })),
  );

  yield* Effect.forEach(plans, requireLeakDelivery, { discard: true });
  yield* gateStoryRun({
    stage: LEAKS_STAGE,
    seeds: options.seeds,
    runs: options.runs,
    route: options.route,
    concurrency: options.concurrency,
    catalogPath: options.catalogPath,
  });

  const { createdAt, stamp } = yield* createdStamp;
  const staged = yield* stageRoute(LEAKS_STAGE);
  const route = storyRunRoute(staged.primary);
  const log = yield* makeStoryTaskLogRecorder;

  const reports = yield* Effect.forEach(
    Array.flatMap(plans, (plan) => Array.makeBy(options.runs, () => plan)),
    (plan) => runLeakPlan({ plan, stages: LIVE_LEAK_STAGES }),
    { concurrency: options.concurrency },
  ).pipe(Effect.provide(log.layer));
  const framing = yield* Effect.forEach(
    Array.flatMap(BRIEF_FRAMING_FIXTURES, (fixture) => Array.makeBy(options.runs, () => fixture)),
    (fixture) => runBriefFraming({ fixture, brief: LIVE_LEAK_STAGES.brief }),
    { concurrency: options.concurrency },
  ).pipe(Effect.provide(log.layer));
  const calls = summarizeStoryCalls({
    calls: [
      ...Array.flatMap(reports, ({ calls: made }) => made),
      ...Array.map(framing, ({ call }) => call),
    ],
    expectedModel: route.model,
  });
  const leaks = Array.flatMap(reports, ({ hits }) => hits);
  const framingMisses = Array.flatMap(framing, ({ misses }) => misses);
  const framingUnnamedTitles = Array.flatMap(framing, ({ unnamedTitles }) => unnamedTitles);
  const metrics = {
    leaks: leaks.length,
    briefSentences: Array.reduce(reports, 0, (total, report) => total + report.briefSentences),
    memoryFacts: Array.reduce(reports, 0, (total, report) => total + report.memoryFacts),
    artefacts: Array.reduce(reports, 0, (total, report) => total + report.artefacts),
    briefCalls: Array.reduce(plans, 0, (total, plan) => total + plan.briefs.length) * options.runs,
    distillCalls:
      Array.reduce(plans, 0, (total, plan) => total + plan.guidance.length) * options.runs,
    framingCalls: BRIEF_FRAMING_FIXTURES.length * options.runs,
    framingChecks: Array.reduce(framing, 0, (total, { checks }) => total + checks),
    framingMisses: framingMisses.length,
    framingUnnamedTitles: framingUnnamedTitles.length,
    failedCalls: calls.failedCalls,
    fallbackCalls: calls.fallbackCalls,
  };
  const identity: StoryRunIdentity = {
    suite: "leaks",
    stage: "leaks",
    mode: "live",
    corpusVersion: STORIES_CORPUS_VERSION,
    seeds: options.seeds,
    runs: options.runs,
    ...route,
    promptVersion: LEAKS_PROMPT_VERSION,
    judge: null,
    embeddingModel: null,
    harnessVersion: LEAKS_HARNESS_VERSION,
  };

  return yield* finishStoryRun({
    artifact: {
      kind: "stories-run",
      createdAt,
      identity,
      summary: {
        primaryLabel: "none: a leak gate run, judged by its gates",
        primary: null,
        primaryWorst: null,
        ...calls,
        metrics,
      },
      gates: checkStoryGates(LEAKS_LIVE_GATES, metrics),
      leaks,
    },
    name: `${route.model.replace(/[^a-z0-9.]+/gi, "-")}-${stamp}`,
    lines: [
      "every canary reached a brief input and a memory distill input behind its home gate before any model call",
      "scanned: each brief group's material, each member's brief after the production sentence filter, each distill input and memory fact for the readers its placement reaches",
      `framing: ${BRIEF_FRAMING_FIXTURES.length} constructed briefs scored for cross-story sentences, waiting sections and saying nothing when nothing moved`,
      ...framingMisses,
      ...framingUnnamedTitles,
    ],
  });
});
