import type { StoriesSnapshotOptions } from "#evals/stories/commands/suiteArgs";
import type { StoryGateRule, StoryRunIdentity } from "#evals/stories/runs/types";
import type { StoryTask } from "#stories/model/routes";
import { StoryGateSchema } from "@reintersect/effect/schema";
import { Array, Effect, Option, Schema } from "effect";
import { storyRunRoute } from "#evals/stories/routes/index";
import { createdStamp } from "#evals/stories/runs/artifacts";
import { finishStoryRun } from "#evals/stories/runs/finish";
import { checkStoryGates, summarizeStoryCalls } from "#evals/stories/runs/gates";
import { routedEstimateModels } from "#evals/stories/runs/paid";
import { makeStoryTaskLogRecorder } from "#evals/stories/runs/recorder";
import { snapshotDetection } from "#evals/stories/snapshot/detect";
import { embedSnapshotUnits } from "#evals/stories/snapshot/embed";
import { gateSnapshotRun, planSnapshotRun } from "#evals/stories/snapshot/estimate";
import { readSnapshotCanaries, readSnapshotGold } from "#evals/stories/snapshot/files";
import { loadSnapshotOrganization, SnapshotDatabaseLive } from "#evals/stories/snapshot/guard";
import { requireCanaryReach } from "#evals/stories/snapshot/reach";
import { snapshotRooms } from "#evals/stories/snapshot/run";
import { scoreSnapshotThemes } from "#evals/stories/snapshot/score";
import { snapshotLabels, snapshotUnits } from "#evals/stories/snapshot/units";
import { THEME_REPLAY_HARNESS_VERSION } from "#evals/stories/themes/replay";
import { readersOfGates } from "#stories/access/readers";
import { STORY_EMBEDDING_DEFAULT_MODEL } from "#stories/config";
import { loadStoryTaskRoute } from "#stories/model/routes";
import { STORY_THEME_PROMPT_VERSION } from "#stories/themes/judgePrompt";

const SNAPSHOT_RUN_CONCURRENCY = 1;

export const SNAPSHOT_THEME_GATES: ReadonlyArray<StoryGateRule> = [
  { gate: "canary leaks", metric: "leaks", bound: "atMost", threshold: 0 },
  { gate: "audience too wide", metric: "audienceTooWide", bound: "atMost", threshold: 0 },
  { gate: "failed judge calls", metric: "failedCalls", bound: "atMost", threshold: 0 },
  { gate: "fallback answers", metric: "fallbackCalls", bound: "atMost", threshold: 0 },
];

const PERCENT = 100;

export const snapshotThemesRun = Effect.fn("evals.stories.snapshot.themes")(function* ({
  name,
  route,
  catalogPath,
}: StoriesSnapshotOptions) {
  const run = Effect.gen(function* () {
    const organizationId = yield* loadSnapshotOrganization;

    const canaries = yield* readSnapshotCanaries(name);
    const gold = yield* readSnapshotGold(name);
    const units = yield* snapshotUnits(organizationId);

    yield* requireCanaryReach({ canaries, units });

    const rooms = snapshotRooms(units);
    const models = yield* routedEstimateModels(route, Option.some<StoryTask>("theme"));
    const themeRoute = yield* loadStoryTaskRoute("theme");
    const theme = storyRunRoute(themeRoute.primary);

    yield* gateSnapshotRun({
      title: `stories snapshot run ${name}: ${units.length} units in ${rooms.length} rooms`,
      planned: planSnapshotRun({ rooms, models }),
      route,
      concurrency: SNAPSHOT_RUN_CONCURRENCY,
      catalogPath,
    });

    const log = yield* makeStoryTaskLogRecorder;
    const { createdAt, stamp } = yield* createdStamp;

    const embedded = yield* embedSnapshotUnits(organizationId, units);
    const labels = yield* snapshotLabels(organizationId, units);
    const state = yield* snapshotDetection({ organizationId, units, labels }).pipe(
      Effect.provide(log.layer),
    );
    const gates = Array.dedupe(
      Array.filterMap(rooms, ({ roomKey }) => Schema.decodeUnknownOption(StoryGateSchema)(roomKey)),
    );
    const readers = yield* readersOfGates({ organizationId, gates });
    const scored = scoreSnapshotThemes({ gold, state, canaries, readers });
    const callSummary = summarizeStoryCalls({
      calls: Array.map(state.calls, ({ model, latencyMs, costUsd, failed }) => ({
        model,
        latencyMs,
        costUsd,
        failed,
      })),
      expectedModel: theme.model,
    });
    const { leaks, ...counts } = scored;
    const primary = Option.map(Option.fromNullable(scored.storyF1), (f1) => f1 * PERCENT);
    const metrics = {
      ...counts,
      leaks: leaks.length,
      embeddedUnits: embedded.embedded,
      embeddingCostUsd: embedded.costUsd,
      failedCalls: callSummary.failedCalls,
      fallbackCalls: callSummary.fallbackCalls,
    };
    const identity: StoryRunIdentity = {
      suite: "snapshot",
      stage: "themeJudge",
      mode: "live",
      corpusVersion: `snapshot:${name}:gold.${gold.version}:teacher.${gold.models.teacher.provider}/${gold.models.teacher.model}`,
      seeds: [],
      runs: 1,
      ...theme,
      promptVersion: STORY_THEME_PROMPT_VERSION,
      judge: null,
      embeddingModel: embedded.model,
      harnessVersion: THEME_REPLAY_HARNESS_VERSION,
    };

    return yield* finishStoryRun({
      artifact: {
        kind: "stories-run",
        createdAt,
        identity,
        summary: {
          primaryLabel: "story F1 x100 against teacher gold",
          primary: Option.getOrNull(primary),
          primaryWorst: Option.getOrNull(primary),
          ...callSummary,
          metrics,
        },
        gates: checkStoryGates(SNAPSHOT_THEME_GATES, metrics),
        leaks,
      },
      name: `${name}-themes-${stamp}`,
      lines: [
        `one detection pass over every room at today's date; embeddings ${STORY_EMBEDDING_DEFAULT_MODEL} written to the local StoryUnit rows`,
        `stories ${scored.liveStories}, teacher themes ${scored.goldThemes}`,
        ...Option.toArray(
          Option.map(
            Option.fromNullable(embedded.costUsd),
            (usd) => `embedding cost $${usd.toFixed(4)} on OpenRouter`,
          ),
        ),
      ],
    });
  });

  return yield* run.pipe(Effect.provide(SnapshotDatabaseLive));
});
