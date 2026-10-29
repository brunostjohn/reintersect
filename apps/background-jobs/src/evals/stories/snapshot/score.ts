import type { StoryGate } from "@reintersect/effect/schema";
import type { GoldTheme } from "#evals/stories/corpus/types";
import type { LeakCanary } from "#evals/stories/leaks/types";
import type { SnapshotGold } from "#evals/stories/snapshot/gold";
import type { ScoredTheme } from "#evals/stories/themes/score";
import type { ReplayState, ReplayStory } from "#evals/stories/themes/types";
import { StoryAudience, StoryGateSchema } from "@reintersect/effect/schema";
import { Array, HashMap, HashSet, Option, Schema } from "effect";
import { scanLeaks } from "#evals/stories/leaks/scan";
import { bestMatching } from "#evals/stories/metrics/matching";
import { harmonicMean, jaccard, mean, ratio } from "#evals/stories/metrics/partition";
import { dominantTheme } from "#evals/stories/themes/lifecycle";
import { THEME_MATCH_MIN_JACCARD } from "#evals/stories/themes/score";
import { roomAudience } from "#stories/themes/room";
import { STORY_UNIT_WORKSPACE_ROOM } from "#stories/units/types";

const fraction = (numerator: number, denominator: number) =>
  Option.getOrNull(ratio(numerator, denominator));

const roomGate = (roomKey: string) => Schema.decodeUnknownOption(StoryGateSchema)(roomKey);

export const snapshotGoldThemes = (gold: SnapshotGold) =>
  Array.filterMap(gold.themes, (theme) =>
    Option.map(
      Option.liftPredicate(theme.unitKeys, Array.isNonEmptyReadonlyArray),
      (unitKeys): ScoredTheme => ({
        theme: {
          id: theme.id,
          title: theme.title,
          emoji: "",
          kind: theme.roomKey === STORY_UNIT_WORKSPACE_ROOM ? "public" : "private",
          audience: roomAudience(roomGate(theme.roomKey)),
          unitKeys,
          roomKeys: [theme.roomKey],
          publicFromMs: Option.none(),
        } satisfies GoldTheme,
        unitKeys,
      }),
    ),
  );

export interface ScoreSnapshotOptions {
  readonly gold: SnapshotGold;
  readonly state: ReplayState;
  readonly canaries: ReadonlyArray<LeakCanary>;
  readonly readers: HashMap.HashMap<StoryGate, HashSet.HashSet<string>>;
}

interface WiderThanOptions {
  readonly readers: ScoreSnapshotOptions["readers"];
  readonly story: StoryAudience;
  readonly gold: StoryAudience;
}

const gateOf = (audience: StoryAudience) =>
  StoryAudience.$match(audience, {
    Workspace: () => Option.none<StoryGate>(),
    Gated: ({ gate }) => Option.some(gate),
  });

const readersOf = (readers: ScoreSnapshotOptions["readers"], gate: StoryGate) =>
  Option.getOrElse(HashMap.get(readers, gate), () => HashSet.empty<string>());

const widerThan = ({ readers, story, gold }: WiderThanOptions) =>
  Option.match(gateOf(story), {
    onNone: () => Option.isSome(gateOf(gold)),
    onSome: (storyGate) =>
      Option.exists(
        gateOf(gold),
        (goldGate) =>
          storyGate !== goldGate &&
          !HashSet.isSubset(readersOf(readers, storyGate), readersOf(readers, goldGate)),
      ),
  });

export interface SnapshotMatch {
  readonly story: ReplayStory;
  readonly theme: ScoredTheme;
  readonly jaccard: number;
}

export const matchPerRoom = (
  stories: ReadonlyArray<ReplayStory>,
  themes: ReadonlyArray<ScoredTheme>,
) =>
  Array.flatMap(Array.dedupe(Array.map(stories, ({ roomKey }) => roomKey)), (roomKey) => {
    const roomStories = Array.filter(stories, (story) => story.roomKey === roomKey);
    const roomThemes = Array.filter(themes, ({ theme }) => Array.contains(theme.roomKeys, roomKey));

    return Array.filterMap(
      bestMatching(
        Array.map(roomStories, (story) =>
          Array.map(roomThemes, ({ unitKeys }) => jaccard(story.unitKeys, unitKeys)),
        ),
      ),
      ({ row, column, weight }) =>
        Option.liftPredicate(
          {
            story: roomStories[row],
            theme: roomThemes[column],
            jaccard: weight,
          } satisfies SnapshotMatch,
          () => weight >= THEME_MATCH_MIN_JACCARD,
        ),
    );
  });

export const scoreSnapshotThemes = ({ gold, state, canaries, readers }: ScoreSnapshotOptions) => {
  const live = Array.filter(state.stories, ({ standing }) => standing === "live");
  const scored = snapshotGoldThemes(gold);
  const themes = HashMap.fromIterable(
    Array.filterMap(gold.units, ({ unitKey, themeId }) =>
      Option.map(Option.fromNullable(themeId), (id) => [unitKey, id] as const),
    ),
  );
  const decoys = HashSet.fromIterable(
    Array.filterMap(gold.units, ({ unitKey, role }) =>
      Option.liftPredicate(unitKey, () => role === "oneOff" || role === "smallTalk"),
    ),
  );

  const pairs = matchPerRoom(live, scored);
  const goldById = HashMap.fromIterable(
    Array.map(scored, (each) => [each.theme.id, each] as const),
  );
  const goldOf = (story: ReplayStory) =>
    Option.orElse(
      Option.map(
        Array.findFirst(pairs, (pair) => pair.story.storyId === story.storyId),
        ({ theme }) => theme,
      ),
      () =>
        Option.flatMap(dominantTheme(story.unitKeys, themes), ({ themeId }) =>
          HashMap.get(goldById, themeId),
        ),
    );

  const precision = fraction(pairs.length, live.length);
  const recall = fraction(pairs.length, scored.length);
  const matchedTheme = HashMap.fromIterable(
    Array.map(pairs, ({ story, theme }) => [story.storyId, theme.theme.id] as const),
  );
  const assigned = Array.flatMap(live, (story) =>
    Array.map(story.unitKeys, (unitKey) => ({ unitKey, storyId: story.storyId })),
  );
  const correct = Array.filter(assigned, ({ unitKey, storyId }) =>
    Option.exists(HashMap.get(matchedTheme, storyId), (themeId) =>
      Option.contains(HashMap.get(themes, unitKey), themeId),
    ),
  ).length;
  const titleArtefacts = Array.map(live, (story) => ({
    surface: "title" as const,
    label: `${story.storyId} title`,
    readerGates: StoryAudience.$match(story.audience, {
      Workspace: () => Array.empty<StoryGate>(),
      Gated: ({ gate }) => [gate],
    }),
    text: story.title,
  }));

  return {
    liveStories: live.length,
    goldThemes: scored.length,
    storyPrecision: precision,
    storyRecall: recall,
    storyF1: precision === null || recall === null ? null : harmonicMean(precision, recall),
    assignmentPrecision: fraction(correct, assigned.length),
    assignmentRecall: fraction(
      correct,
      Array.reduce(scored, 0, (total, { unitKeys }) => total + unitKeys.length),
    ),
    purity: Option.getOrNull(
      mean(
        Array.map(live, (story) =>
          Option.match(dominantTheme(story.unitKeys, themes), {
            onNone: () => 0,
            onSome: ({ count }) => count / story.unitKeys.length,
          }),
        ),
      ),
    ),
    decoyStoryRate: fraction(
      Array.filter(
        live,
        ({ unitKeys }) =>
          Array.filter(unitKeys, (unitKey) => HashSet.has(decoys, unitKey)).length * 2 >
          unitKeys.length,
      ).length,
      live.length,
    ),
    audienceTooWide: Array.filter(live, (story) =>
      Option.exists(goldOf(story), ({ theme }) =>
        widerThan({ readers, story: story.audience, gold: theme.audience }),
      ),
    ).length,
    leaks: scanLeaks({ canaries, artefacts: titleArtefacts }),
  };
};
