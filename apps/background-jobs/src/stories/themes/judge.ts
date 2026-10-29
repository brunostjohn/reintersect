import type {
  DismissedStoryTitle,
  StoryThemeJudgeCluster,
  StoryThemeJudgeOutput,
  ThemeJudgeCluster,
  ThemeJudgeClusterResult,
  ThemeJudgeHandledCluster,
  ThemeJudgeHandles,
  ThemeJudgeResult,
  ThemeJudgeStory,
} from "#stories/themes/judgeSchemas";
import { Array, Effect, HashMap, HashSet, Match, Option, pipe, String } from "effect";
import { STORY_PROSE } from "#stories/config";
import { runStoryTask } from "#stories/task/run";
import {
  STORY_THEME_MAX_CLUSTERS,
  STORY_THEME_MAX_SPLITS,
  STORY_THEME_PROMPT_VERSION,
  STORY_THEME_TITLE_MAX_WORDS,
  themeJudgeHandles,
  themeJudgePrompt,
} from "#stories/themes/judgePrompt";
import {
  StoryThemeJudgeOutputSchema,
  ThemeJudgeSplit,
  ThemeJudgeVerdict,
} from "#stories/themes/judgeSchemas";
import { countEmoji, proseFeedback, proseViolations } from "#voice/check";

export const STORY_THEME_NEW_STORY_CONFIDENCE = 0.7;

export const STORY_THEME_NEW_STORY_LONG_RUNNING = 0.6;

export const STORY_THEME_JOIN_CONFIDENCE = 0.6;

const MIN_SPLIT_UNITS = 2;

const GRAPHEMES = new Intl.Segmenter("en", { granularity: "grapheme" });

export const problemWhen = (broken: boolean, problem: string) =>
  Option.liftPredicate(problem, () => broken);

export const isUnitInterval = (value: number) => value >= 0 && value <= 1;

export const isOneEmoji = (emoji: string) =>
  Array.fromIterable(GRAPHEMES.segment(emoji.trim())).length === 1 && countEmoji(emoji) === 1;

export const repeated = (values: ReadonlyArray<string>) =>
  Array.filter(
    Array.dedupe(values),
    (value) => Array.filter(values, (other) => other === value).length > 1,
  );

const normalTitle = (title: string) => title.trim().toLowerCase().replace(/\s+/g, " ");

const dismissedTitled = (dismissed: ReadonlyArray<DismissedStoryTitle>, title: string) =>
  Array.findFirst(dismissed, (story) => normalTitle(story.title) === normalTitle(title));

export const titleProblems = (label: string, title: string) => {
  const words = Array.filter(title.trim().split(/\s+/), String.isNonEmpty);

  return [
    ...Option.toArray(
      problemWhen(
        words.length < 1 || words.length > STORY_THEME_TITLE_MAX_WORDS,
        `${label} "${title}" must have 1 to ${STORY_THEME_TITLE_MAX_WORDS} words.`,
      ),
    ),
    ...Array.map(
      proseViolations(title, STORY_PROSE),
      (violation) => `${label} "${title}": ${proseFeedback([violation])}`,
    ),
  ];
};

interface ClusterProblemsOptions {
  readonly entry: StoryThemeJudgeCluster;
  readonly handled: ThemeJudgeHandledCluster;
  readonly stories: HashMap.HashMap<string, ThemeJudgeStory>;
}

const clusterProblems = ({ entry, handled, stories }: ClusterProblemsOptions) => {
  const label = entry.cluster;
  const isNewStory = entry.verdict === "new_story";
  const isOneOff = entry.verdict === "one_off" || entry.verdict === "small_talk";
  const units = HashSet.fromIterable(Array.map(handled.units, ({ handle }) => handle));
  const outliers = Array.dedupe(entry.outliers);
  const splitUnits = Array.flatMap(entry.splitInto, (split) => Array.dedupe(split.units));
  const notInCluster = (handles: ReadonlyArray<string>) =>
    Array.filter(handles, (handle) => !HashSet.has(units, handle));

  const fields = Array.getSomes([
    problemWhen(
      entry.verdict === "joins_story" && entry.story === null,
      `${label} joins a story but story is null. Give the id of the story it joins.`,
    ),
    problemWhen(
      entry.story !== null && !HashMap.has(stories, entry.story),
      `${label} names story ${entry.story}, which isn't one of the listed stories.`,
    ),
    problemWhen(isNewStory && entry.title === null, `${label} is a new_story without a title.`),
    problemWhen(isNewStory && entry.emoji === null, `${label} is a new_story without an emoji.`),
    problemWhen(
      isNewStory && entry.emoji !== null && !isOneEmoji(entry.emoji),
      `${label} emoji must be exactly one emoji.`,
    ),
    problemWhen(!isUnitInterval(entry.confidence), `${label} confidence must be from 0 to 1.`),
    problemWhen(!isUnitInterval(entry.longRunning), `${label} longRunning must be from 0 to 1.`),
    problemWhen(
      entry.splitInto.length > STORY_THEME_MAX_SPLITS,
      `${label} splits into more than ${STORY_THEME_MAX_SPLITS} themes.`,
    ),
    problemWhen(
      isOneOff && HashSet.every(units, (handle) => Array.contains(outliers, handle)),
      `${label} is ${entry.verdict} but lists every unit as an outlier. Leave the ${entry.verdict} units out of outliers.`,
    ),
  ]);

  const splits = Array.flatMap(entry.splitInto, ({ title, emoji, units: members }) => [
    ...Array.map(
      notInCluster(Array.dedupe(members)),
      (handle) => `${label} split "${title}" lists ${handle}, which isn't one of its units.`,
    ),
    ...Option.toArray(
      problemWhen(
        Array.dedupe(members).length < MIN_SPLIT_UNITS,
        `${label} split "${title}" needs at least ${MIN_SPLIT_UNITS} units.`,
      ),
    ),
    ...Option.toArray(
      problemWhen(!isOneEmoji(emoji), `${label} split "${title}" emoji must be exactly one emoji.`),
    ),
    ...titleProblems(`${label} split title`, title),
  ]);

  return [
    ...fields,
    ...Array.map(
      notInCluster(outliers),
      (handle) => `${label} lists outlier ${handle}, which isn't one of its units.`,
    ),
    ...splits,
    ...Array.map(
      repeated(splitUnits),
      (handle) => `${label} puts ${handle} in more than one split.`,
    ),
    ...Array.map(
      Array.filter(outliers, (handle) => Array.contains(splitUnits, handle)),
      (handle) => `${label} lists ${handle} as an outlier and in a split.`,
    ),
    ...pipe(
      Option.fromNullable(entry.title),
      Option.filter(() => isNewStory),
      Option.match({ onNone: () => [], onSome: (title) => titleProblems(`${label} title`, title) }),
    ),
  ];
};

const themeJudgeProblems = (output: StoryThemeJudgeOutput, handles: ThemeJudgeHandles) => {
  const clusters = HashMap.fromIterable(
    Array.map(handles.clusters, (handled) => [handled.handle, handled]),
  );
  const stories = HashMap.fromIterable(
    Array.map(handles.stories, ({ handle, story }) => [handle, story]),
  );
  const answered = Array.map(output.clusters, ({ cluster }) => cluster);

  const coverage = [
    ...Array.map(
      Array.filter(Array.dedupe(answered), (handle) => !HashMap.has(clusters, handle)),
      (handle) => `${handle} isn't one of the clusters. Judge only the listed clusters.`,
    ),
    ...Array.map(repeated(answered), (handle) => `${handle} is judged more than once.`),
    ...Array.filterMap(handles.clusters, ({ handle }) =>
      problemWhen(!Array.contains(answered, handle), `${handle} is missing. Judge every cluster.`),
    ),
  ];

  const merges = Array.flatMap(output.mergeHints, ({ keep, absorb, confidence }) =>
    Array.getSomes([
      problemWhen(
        !HashMap.has(stories, keep),
        `A merge hint keeps ${keep}, which isn't one of the listed stories.`,
      ),
      problemWhen(
        !HashMap.has(stories, absorb),
        `A merge hint absorbs ${absorb}, which isn't one of the listed stories.`,
      ),
      problemWhen(keep === absorb, `A merge hint keeps and absorbs the same story ${keep}.`),
      problemWhen(
        !isUnitInterval(confidence),
        `The merge hint for ${keep} and ${absorb} needs a confidence from 0 to 1.`,
      ),
    ]),
  );

  const entries = Array.flatMap(output.clusters, (entry) =>
    Option.match(HashMap.get(clusters, entry.cluster), {
      onNone: () => [],
      onSome: (handled) => clusterProblems({ entry, handled, stories }),
    }),
  );

  return Array.dedupe([...coverage, ...entries, ...merges]);
};

interface VerdictOptions {
  readonly entry: StoryThemeJudgeCluster;
  readonly stories: HashMap.HashMap<string, ThemeJudgeStory>;
}

const verdictOf = ({ entry, stories }: VerdictOptions) =>
  Match.value(entry.verdict).pipe(
    Match.when("new_story", () =>
      Option.map(
        Option.all({
          title: Option.fromNullable(entry.title),
          emoji: Option.fromNullable(entry.emoji),
        }),
        ({ title, emoji }): ThemeJudgeVerdict =>
          ThemeJudgeVerdict.NewStory({ title: title.trim(), emoji: emoji.trim() }),
      ),
    ),
    Match.when("joins_story", () =>
      Option.map(
        Option.flatMap(Option.fromNullable(entry.story), (handle) => HashMap.get(stories, handle)),
        (story): ThemeJudgeVerdict =>
          story.dismissed
            ? ThemeJudgeVerdict.Absorbed({ storyId: story.id })
            : ThemeJudgeVerdict.JoinsStory({ storyId: story.id }),
      ),
    ),
    Match.when("one_off", () => Option.some(ThemeJudgeVerdict.OneOff())),
    Match.when("small_talk", () => Option.some(ThemeJudgeVerdict.SmallTalk())),
    Match.exhaustive,
  );

const clearsThreshold = (
  verdict: ThemeJudgeVerdict,
  entry: Pick<StoryThemeJudgeCluster, "confidence" | "longRunning">,
) =>
  ThemeJudgeVerdict.$match(verdict, {
    NewStory: () =>
      entry.confidence >= STORY_THEME_NEW_STORY_CONFIDENCE &&
      entry.longRunning >= STORY_THEME_NEW_STORY_LONG_RUNNING,
    JoinsStory: () => entry.confidence >= STORY_THEME_JOIN_CONFIDENCE,
    Absorbed: () => entry.confidence >= STORY_THEME_JOIN_CONFIDENCE,
    OneOff: () => true,
    SmallTalk: () => true,
  });

export const absorbDismissedTitles = (
  result: ThemeJudgeClusterResult,
  dismissed: ReadonlyArray<DismissedStoryTitle>,
) => {
  const verdict = pipe(
    Option.liftPredicate(result.verdict, ThemeJudgeVerdict.$is("NewStory")),
    Option.flatMap(({ title }) => dismissedTitled(dismissed, title)),
    Option.match({
      onNone: () => result.verdict,
      onSome: (story): ThemeJudgeVerdict => ThemeJudgeVerdict.Absorbed({ storyId: story.id }),
    }),
  );

  return {
    ...result,
    verdict,
    thresholded: clearsThreshold(verdict, result),
    splits: Array.map(result.splits, (split) =>
      pipe(
        Option.liftPredicate(split, ThemeJudgeSplit.$is("NewTheme")),
        Option.flatMap(({ title }) => dismissedTitled(dismissed, title)),
        Option.match({
          onNone: () => split,
          onSome: (story): ThemeJudgeSplit =>
            ThemeJudgeSplit.Absorbed({ storyId: story.id, unitIds: split.unitIds }),
        }),
      ),
    ),
  } satisfies ThemeJudgeClusterResult;
};

interface ClusterResultOptions extends VerdictOptions {
  readonly handled: ThemeJudgeHandledCluster;
  readonly dismissed: ReadonlyArray<DismissedStoryTitle>;
}

const clusterResult = ({ handled, dismissed, ...options }: ClusterResultOptions) => {
  const { entry } = options;
  const unitIds = HashMap.fromIterable(
    Array.map(handled.units, ({ handle, unit }) => [handle, unit.id]),
  );
  const idsOf = (handles: ReadonlyArray<string>) =>
    Array.filterMap(Array.dedupe(handles), (handle) => HashMap.get(unitIds, handle));

  return Option.map(verdictOf(options), (verdict) =>
    absorbDismissedTitles(
      {
        cluster: handled.cluster,
        verdict,
        thresholded: clearsThreshold(verdict, entry),
        confidence: entry.confidence,
        longRunning: entry.longRunning,
        outlierIds: idsOf(entry.outliers),
        splits: Array.map(entry.splitInto, ({ title, emoji, units }) =>
          ThemeJudgeSplit.NewTheme({
            title: title.trim(),
            emoji: emoji.trim(),
            unitIds: idsOf(units),
          }),
        ),
        reason: entry.reason,
      },
      dismissed,
    ),
  );
};

export interface JudgeThemesOptions {
  readonly organizationId: string;
  readonly clusters: Array.NonEmptyReadonlyArray<ThemeJudgeCluster>;
  readonly stories: ReadonlyArray<ThemeJudgeStory>;
  readonly privacy: boolean;
}

export const judgeThemes = Effect.fn("stories.themes.judge")(function* ({
  organizationId,
  clusters,
  stories,
  privacy,
}: JudgeThemesOptions) {
  yield* Effect.when(
    Effect.dieMessage(`The theme judge takes at most ${STORY_THEME_MAX_CLUSTERS} clusters a call`),
    () => clusters.length > STORY_THEME_MAX_CLUSTERS,
  );

  const handles = themeJudgeHandles({ clusters, stories });
  const storiesByHandle = HashMap.fromIterable(
    Array.map(handles.stories, ({ handle, story }) => [handle, story]),
  );
  const dismissed = Array.filterMap(handles.stories, ({ story }) =>
    Option.liftPredicate(story, ({ dismissed: isDismissed }) => isDismissed),
  );

  yield* Effect.annotateCurrentSpan({
    "story.theme.clusters": clusters.length,
    "story.theme.stories": handles.stories.length,
  });

  const { value, ...meta } = yield* runStoryTask({
    task: "theme",
    organizationId,
    schema: StoryThemeJudgeOutputSchema,
    prompt: themeJudgePrompt({ clusters, stories }),
    problems: (output) => themeJudgeProblems(output, handles),
    promptVersion: STORY_THEME_PROMPT_VERSION,
    privacy,
  });
  const answers = HashMap.fromIterable(
    Array.map(value.clusters, (entry) => [entry.cluster, entry]),
  );

  return {
    ...meta,
    clusters: Array.filterMap(handles.clusters, (handled) =>
      Option.flatMap(HashMap.get(answers, handled.handle), (entry) =>
        clusterResult({ handled, entry, stories: storiesByHandle, dismissed }),
      ),
    ),
    mergeHints: Array.filterMap(value.mergeHints, ({ keep, absorb, confidence }) =>
      Option.map(
        Option.all({
          kept: HashMap.get(storiesByHandle, keep),
          absorbed: HashMap.get(storiesByHandle, absorb),
        }),
        ({ kept, absorbed }) => ({
          keepStoryId: kept.id,
          absorbStoryId: absorbed.id,
          confidence,
        }),
      ),
    ),
  } satisfies ThemeJudgeResult;
});
