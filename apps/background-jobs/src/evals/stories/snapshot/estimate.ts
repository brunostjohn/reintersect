import type { StoryRouteChoice } from "#evals/stories/routes/types";
import type { PlannedStoryCalls, StoryEstimateModels } from "#evals/stories/types";
import type { SourceLabel } from "#stories/assign/types";
import type { LoadedStoryUnit } from "#stories/units/types";
import { Array, Console, Effect, HashMap, Number, Option } from "effect";
import { estimateRowLine, priceStoryCalls, storyPricesFor } from "#evals/stories/estimate/index";
import { REASONING_TOKENS, tokensOf } from "#evals/stories/estimate/themes";
import { storyWallTimeLine } from "#evals/stories/estimate/wallTime";
import { enforceStoryRouteSpend } from "#evals/stories/runs/paid";
import { AUDIT_CHUNK, auditPrompt } from "#evals/stories/snapshot/audit";
import { EMPTY_TEACHER_PASS, TEACHER_CHUNK, teacherPrompt } from "#evals/stories/snapshot/teacher";
import { STORY_EMBEDDING_DEFAULT_MODEL } from "#stories/config";
import { STORY_EMBEDDING_CHUNK } from "#stories/themes/embed";
import { STORY_THEME_MAX_CLUSTERS, themeJudgePrompt } from "#stories/themes/judgePrompt";

export const SNAPSHOT_DISPUTE_SHARE = 0.25;

export const SNAPSHOT_THEME_SHARE_PER_UNIT = 0.25;

export const TEACHER_OUTPUT_TOKENS_PER_UNIT = 30;

export const AUDIT_OUTPUT_TOKENS_PER_UNIT = 12;

export const AUDIT_INPUT_TOKENS_PER_UNIT = 200;

export const THEME_OUTPUT_TOKENS_PER_CLUSTER = 160;

export const THEME_PROMPT_TOKENS_PER_CLUSTER = 220;

export interface SnapshotRoomShape {
  readonly roomKey: string;
  readonly units: ReadonlyArray<LoadedStoryUnit>;
}

interface TeacherInputOptions {
  readonly shape: SnapshotRoomShape;
  readonly labels: HashMap.HashMap<string, SourceLabel>;
}

const teacherInputTokens = ({ shape, labels }: TeacherInputOptions) =>
  Number.sumAll(
    Array.map(Array.chunksOf(shape.units, TEACHER_CHUNK), (chunk) => {
      const prompt = teacherPrompt({
        state: EMPTY_TEACHER_PASS,
        chunk: Array.map(chunk, (unit, index) => ({
          key: `u${index + 1}`,
          unit,
          title: Option.getOrElse(
            Option.map(HashMap.get(labels, unit.draft.sourceKey), ({ title }) => title),
            () => "Untitled",
          ),
        })),
        titles: HashMap.empty(),
        roomLabel: shape.roomKey,
      });

      return tokensOf(prompt.instructions) + tokensOf(prompt.user);
    }),
  );

export interface LabelPlanOptions {
  readonly rooms: ReadonlyArray<SnapshotRoomShape>;
  readonly labels: HashMap.HashMap<string, SourceLabel>;
  readonly models: StoryEstimateModels;
}

export const planSnapshotLabels = ({ rooms, labels, models }: LabelPlanOptions) => {
  const units = Number.sumAll(Array.map(rooms, (room) => room.units.length));
  const teacherCalls = Number.sumAll(
    Array.map(rooms, (room) => 2 * Math.ceil(room.units.length / TEACHER_CHUNK)),
  );
  const disputed = Math.ceil(units * SNAPSHOT_DISPUTE_SHARE);
  const auditInstructions = tokensOf(
    auditPrompt({ disputes: [], describe: () => "" }).instructions,
  );

  return [
    {
      label: "teacher passes (two orders over every room)",
      model: models.task("label"),
      reasoning: "high",
      route: models.route,
      kind: "run",
      calls: teacherCalls,
      inputTokens:
        2 * Number.sumAll(Array.map(rooms, (shape) => teacherInputTokens({ shape, labels }))),
      outputTokens:
        2 * units * TEACHER_OUTPUT_TOKENS_PER_UNIT + teacherCalls * REASONING_TOKENS.high,
    },
    {
      label: `audit judge (assumes ${SNAPSHOT_DISPUTE_SHARE * 100}% of units disputed)`,
      model: models.judge,
      reasoning: "low",
      route: models.route,
      kind: "run",
      calls: Math.ceil(disputed / AUDIT_CHUNK),
      inputTokens:
        Math.ceil(disputed / AUDIT_CHUNK) * auditInstructions +
        disputed * AUDIT_INPUT_TOKENS_PER_UNIT,
      outputTokens:
        disputed * AUDIT_OUTPUT_TOKENS_PER_UNIT +
        Math.ceil(disputed / AUDIT_CHUNK) * REASONING_TOKENS.low,
    },
  ] satisfies ReadonlyArray<PlannedStoryCalls>;
};

export interface RunPlanOptions {
  readonly rooms: ReadonlyArray<SnapshotRoomShape>;
  readonly models: StoryEstimateModels;
}

export const planSnapshotRun = ({ rooms, models }: RunPlanOptions) => {
  const units = Array.flatMap(rooms, (room) => room.units);
  const clusters = Math.ceil(units.length * SNAPSHOT_THEME_SHARE_PER_UNIT);
  const calls = Math.ceil(clusters / STORY_THEME_MAX_CLUSTERS);
  const instructions = tokensOf(themeJudgePrompt({ clusters: [], stories: [] }).instructions);

  return [
    {
      label: "unit embeddings (units without a current embedding; OpenRouter on every route)",
      model: STORY_EMBEDDING_DEFAULT_MODEL,
      reasoning: "none",
      route: "openrouter",
      kind: "run",
      calls: Math.ceil(units.length / STORY_EMBEDDING_CHUNK),
      inputTokens: Number.sumAll(Array.map(units, ({ text }) => tokensOf(text))),
      outputTokens: 0,
    },
    {
      label: `theme judge (assumes ${SNAPSHOT_THEME_SHARE_PER_UNIT} clusters per unit)`,
      model: models.task("theme"),
      reasoning: "low",
      route: models.route,
      kind: "run",
      calls,
      inputTokens: calls * instructions + clusters * THEME_PROMPT_TOKENS_PER_CLUSTER,
      outputTokens: clusters * THEME_OUTPUT_TOKENS_PER_CLUSTER + calls * REASONING_TOKENS.low,
    },
  ] satisfies ReadonlyArray<PlannedStoryCalls>;
};

const disclosureLine = (route: StoryRouteChoice) =>
  route._tag === "OpenRouter"
    ? "  this sends our own workspace's content, private rooms included, to OpenRouter; every paid run needs this estimate and Bruno's go first"
    : "  this sends our own workspace's content, private rooms included, to the local claude or codex subscription, and the unit texts to OpenRouter embeddings";

export interface GateSnapshotRunOptions {
  readonly title: string;
  readonly planned: ReadonlyArray<PlannedStoryCalls>;
  readonly route: StoryRouteChoice;
  readonly concurrency: number;
  readonly catalogPath: Option.Option<string>;
}

export const gateSnapshotRun = Effect.fn("evals.stories.snapshot.gate")(function* ({
  title,
  planned,
  route,
  concurrency,
  catalogPath,
}: GateSnapshotRunOptions) {
  const prices = yield* storyPricesFor(planned, catalogPath);
  const priced = priceStoryCalls(planned, prices);
  const openRouterUsd = Number.sumAll(
    Array.getSomes(
      Array.map(
        Array.filter(priced, ({ route: rowRoute }) => rowRoute === "openrouter"),
        ({ usd }) => usd,
      ),
    ),
  );

  yield* Console.log(
    Array.join(
      [
        `${title}; nothing was run`,
        ...Array.map(priced, estimateRowLine),
        `  OpenRouter total: about $${openRouterUsd.toFixed(2)}`,
        storyWallTimeLine(priced, concurrency),
        disclosureLine(route),
      ],
      "\n",
    ),
  );

  return yield* enforceStoryRouteSpend({ route, priced, command: title });
});
