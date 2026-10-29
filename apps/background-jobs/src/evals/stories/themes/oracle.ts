import type { StoriesCorpus } from "#evals/stories/corpus/types";
import type { ReplayState, ThemeJudgeRequest, ThemeJudgeStage } from "#evals/stories/themes/types";
import type {
  ThemeJudgeCluster,
  ThemeJudgeClusterResult,
  ThemeJudgeStory,
} from "#stories/themes/judgeSchemas";
import { Array, Effect, Either, HashMap, Option, pipe } from "effect";
import { dominantTheme, unitThemes } from "#evals/stories/themes/lifecycle";
import { ThemeJudgeVerdict } from "#stories/themes/judgeSchemas";

export const ORACLE_THEME_JUDGE_MODEL = "oracle/gold";

const ORACLE_REASON = "Gold oracle verdict for the dry run.";

interface OracleContext {
  readonly corpus: StoriesCorpus;
  readonly themes: HashMap.HashMap<string, string>;
  readonly smallTalk: HashMap.HashMap<string, boolean>;
  readonly state: ReplayState;
}

const storyTheme = (context: OracleContext, story: ThemeJudgeStory) =>
  pipe(
    Array.findFirst(context.state.stories, ({ storyId }) => storyId === story.id),
    Option.flatMap(({ unitKeys }) => dominantTheme(unitKeys, context.themes)),
    Option.map(({ themeId }) => themeId),
  );

const decoyVerdict = (context: OracleContext, unitKeys: ReadonlyArray<string>) => {
  const chatter = Array.filter(unitKeys, (unitKey) =>
    Option.getOrElse(HashMap.get(context.smallTalk, unitKey), () => false),
  );

  return chatter.length * 2 > unitKeys.length
    ? ThemeJudgeVerdict.SmallTalk()
    : ThemeJudgeVerdict.OneOff();
};

const decoyOutliers = (context: OracleContext, unitKeys: ReadonlyArray<string>) => {
  const themed = Array.filter(unitKeys, (unitKey) => HashMap.has(context.themes, unitKey));

  return themed.length < unitKeys.length ? themed : [];
};

interface OracleVerdictOptions {
  readonly context: OracleContext;
  readonly cluster: ThemeJudgeCluster;
  readonly stories: ReadonlyArray<ThemeJudgeStory>;
}

const oracleResult = ({ context, cluster, stories }: OracleVerdictOptions) => {
  const unitKeys = Array.map(cluster.units, ({ id }) => id);
  const themed = Option.filter(
    dominantTheme(unitKeys, context.themes),
    ({ count }) => count * 2 > unitKeys.length,
  );

  const verdict = Option.match(themed, {
    onNone: () => decoyVerdict(context, unitKeys),
    onSome: ({ themeId }) =>
      Option.match(
        Array.findFirst(stories, (story) => Option.contains(storyTheme(context, story), themeId)),
        {
          onSome: (story) =>
            story.dismissed
              ? ThemeJudgeVerdict.Absorbed({ storyId: story.id })
              : ThemeJudgeVerdict.JoinsStory({ storyId: story.id }),
          onNone: () =>
            Option.match(
              Array.findFirst(context.corpus.themes, ({ id }) => id === themeId),
              {
                onNone: () => ThemeJudgeVerdict.OneOff(),
                onSome: ({ title, emoji }) => ThemeJudgeVerdict.NewStory({ title, emoji }),
              },
            ),
        },
      ),
  });

  return {
    cluster,
    verdict,
    thresholded: true,
    confidence: 1,
    longRunning: 1,
    outlierIds: Option.match(themed, {
      onNone: () => decoyOutliers(context, unitKeys),
      onSome: ({ themeId }) =>
        Array.filter(
          unitKeys,
          (unitKey) => !Option.contains(HashMap.get(context.themes, unitKey), themeId),
        ),
    }),
    splits: [],
    reason: ORACLE_REASON,
  } satisfies ThemeJudgeClusterResult;
};

export const oracleThemeJudgeStage = (corpus: StoriesCorpus): ThemeJudgeStage<never, never> => {
  const themes = unitThemes(corpus);
  const smallTalk = HashMap.fromIterable(
    Array.map(corpus.units, ({ unitKey, role }) => [unitKey, role === "smallTalk"] as const),
  );

  return {
    name: "oracle",
    judge: (request: ThemeJudgeRequest, state: ReplayState) =>
      Effect.succeed(
        Either.right({
          clusters: Array.map(request.clusters, (cluster) =>
            oracleResult({
              context: { corpus, themes, smallTalk, state },
              cluster,
              stories: request.stories,
            }),
          ),
          costUsd: 0,
          latencyMs: 0,
          repaired: false,
          model: ORACLE_THEME_JUDGE_MODEL,
        }),
      ),
    checkSameRun: () =>
      Effect.succeed(
        Either.right({
          groups: [],
          costUsd: 0,
          latencyMs: 0,
          repaired: false,
          model: ORACLE_THEME_JUDGE_MODEL,
        }),
      ),
  };
};
