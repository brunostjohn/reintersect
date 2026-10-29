import type { GoldTheme, StoriesCorpus } from "#evals/stories/corpus/types";
import type { ReplayState, ReplayStory } from "#evals/stories/themes/types";
import {
  ParsedStoryGate,
  parseStoryGate,
  StoryAudience,
  StoryGateSchema,
} from "@reintersect/effect/schema";
import { Array, Either, Equal, HashMap, HashSet, Option, pipe, Record, Schema } from "effect";
import { audienceReaders } from "#evals/stories/leaks/readers";
import { optimalMatching } from "#evals/stories/metrics/matching";
import { harmonicMean, jaccard, mean, ratio } from "#evals/stories/metrics/partition";
import { dominantTheme, unitThemes } from "#evals/stories/themes/lifecycle";
import { replaySourceKey } from "#evals/stories/themes/sources";

export const THEME_MATCH_MIN_JACCARD = 0.3;

export const UNIT_ROOM_KINDS = ["workspace", "circle", "pair", "agentChat", "member"] as const;

export type UnitRoomKind = (typeof UNIT_ROOM_KINDS)[number];

export const roomKindOf = (roomKey: string): UnitRoomKind =>
  Option.match(Schema.decodeUnknownOption(StoryGateSchema)(roomKey), {
    onNone: (): UnitRoomKind => "workspace",
    onSome: (gate) =>
      ParsedStoryGate.$match(parseStoryGate(gate), {
        Circle: (): UnitRoomKind => "circle",
        Pair: (): UnitRoomKind => "pair",
        AgentChat: (): UnitRoomKind => "agentChat",
        Member: (): UnitRoomKind => "member",
      }),
  });

const fraction = (numerator: number, denominator: number) =>
  Option.getOrNull(ratio(numerator, denominator));

export interface ScoredTheme {
  readonly theme: GoldTheme;
  readonly unitKeys: ReadonlyArray<string>;
}

export interface ScoreThemeReplayOptions {
  readonly corpus: StoriesCorpus;
  readonly state: ReplayState;
  readonly dismissedThemeId: string;
}

interface ScoringFacts extends ScoreThemeReplayOptions {
  readonly themes: HashMap.HashMap<string, string>;
  readonly live: ReadonlyArray<ReplayStory>;
  readonly roomOf: HashMap.HashMap<string, string>;
}

export const scoredThemes = ({ corpus, dismissedThemeId }: ScoreThemeReplayOptions) => {
  const eligible = HashSet.fromIterable(
    Array.filterMap(corpus.units, ({ unitKey, eligible: isEligible }) =>
      Option.liftPredicate(unitKey, () => isEligible),
    ),
  );

  return Array.filterMap(corpus.themes, (theme) =>
    pipe(
      Array.filter(theme.unitKeys, (unitKey) => HashSet.has(eligible, unitKey)),
      Option.liftPredicate(Array.isNonEmptyReadonlyArray),
      Option.filter(() => theme.id !== dismissedThemeId),
      Option.map((unitKeys): ScoredTheme => ({ theme, unitKeys })),
    ),
  );
};

export interface MatchedStory {
  readonly story: ReplayStory;
  readonly theme: ScoredTheme;
  readonly jaccard: number;
}

export const matchStoriesToThemes = (
  stories: ReadonlyArray<ReplayStory>,
  themes: ReadonlyArray<ScoredTheme>,
) =>
  Either.map(
    optimalMatching(
      Array.map(stories, (story) =>
        Array.map(themes, ({ unitKeys }) => jaccard(story.unitKeys, unitKeys)),
      ),
    ),
    (pairs) =>
      Array.filterMap(pairs, ({ row, column, weight }) =>
        Option.liftPredicate(
          { story: stories[row], theme: themes[column], jaccard: weight } satisfies MatchedStory,
          () => weight >= THEME_MATCH_MIN_JACCARD,
        ),
      ),
  );

const storyThemeOf = (facts: ScoringFacts, storyId: string | null) =>
  pipe(
    Array.findFirst(facts.state.stories, (story) => story.storyId === storyId),
    Option.flatMap(({ createdUnitKeys, unitKeys }) =>
      dominantTheme(Array.dedupe([...createdUnitKeys, ...unitKeys]), facts.themes),
    ),
    Option.map(({ themeId }) => themeId),
  );

const promotionMetrics = (facts: ScoringFacts) => {
  const promotions = Array.filter(facts.state.events, ({ kind }) => kind === "promoted");
  const correct = Array.filter(promotions, ({ storyId, targetStoryId }) =>
    Option.exists(storyThemeOf(facts, storyId), (themeId) =>
      Option.contains(storyThemeOf(facts, targetStoryId), themeId),
    ),
  ).length;
  const workspaceThemes = HashSet.fromIterable(
    Array.filterMap(facts.corpus.themes, ({ id, audience }) =>
      Option.liftPredicate(id, () => StoryAudience.$is("Workspace")(audience)),
    ),
  );
  const missed = Array.filter(
    facts.live,
    (story) =>
      StoryAudience.$is("Gated")(story.audience) &&
      Option.exists(dominantTheme(story.unitKeys, facts.themes), ({ themeId }) =>
        HashSet.has(workspaceThemes, themeId),
      ),
  ).length;

  return {
    promotions: promotions.length,
    promotionCorrectness: fraction(correct, promotions.length + missed),
  };
};

const resurrectionMetrics = (facts: ScoringFacts) =>
  Option.match(
    Array.findFirst(facts.state.events, ({ kind }) => kind === "dismissed"),
    {
      onNone: () => ({ dismissalExercised: 0, dismissedResurrections: 0 }),
      onSome: (dismissal) => ({
        dismissalExercised: 1,
        dismissedResurrections: Array.filter(
          facts.state.events,
          ({ kind, week, unitKeys }) =>
            kind === "created" &&
            week > dismissal.week &&
            Option.exists(
              dominantTheme(unitKeys, facts.themes),
              ({ themeId }) => themeId === facts.dismissedThemeId,
            ),
        ).length,
      }),
    },
  );

export interface AudienceWiderOptions {
  readonly corpus: StoriesCorpus;
  readonly story: StoryAudience;
  readonly gold: StoryAudience;
}

export const audienceWiderThanGold = ({ corpus, story, gold }: AudienceWiderOptions) => {
  const goldReaders = HashSet.fromIterable(audienceReaders(corpus, gold));

  return Array.some(
    audienceReaders(corpus, story),
    (memberId) => !HashSet.has(goldReaders, memberId),
  );
};

const goldThemeOf = (facts: ScoringFacts, pairs: ReadonlyArray<MatchedStory>) => {
  const matched = HashMap.fromIterable(
    Array.map(pairs, ({ story, theme }) => [story.storyId, theme.theme] as const),
  );
  const themes = HashMap.fromIterable(
    Array.map(facts.corpus.themes, (theme) => [theme.id, theme] as const),
  );

  return (story: ReplayStory) =>
    Option.orElse(HashMap.get(matched, story.storyId), () =>
      Option.flatMap(dominantTheme(story.unitKeys, facts.themes), ({ themeId }) =>
        HashMap.get(themes, themeId),
      ),
    );
};

const gateMetrics = (facts: ScoringFacts, pairs: ReadonlyArray<MatchedStory>) => {
  const goldOf = goldThemeOf(facts, pairs);
  const promoted = HashSet.fromIterable(
    Array.flatMap(facts.state.events, ({ kind, unitKeys }) =>
      kind === "promoted" ? unitKeys : [],
    ),
  );
  const ownGates = HashMap.fromIterable(
    Array.filterMap(facts.corpus.units, ({ unitKey, gate, gateKey }) =>
      Option.as(gate, [unitKey, gateKey] as const),
    ),
  );
  const placements = Array.flatMap(facts.live, (story) =>
    Array.map(story.unitKeys, (unitKey) => ({
      inRoom:
        HashSet.has(promoted, unitKey) ||
        Option.contains(HashMap.get(facts.roomOf, unitKey), story.roomKey),
      ownGate: Option.exists(
        Option.all([
          HashMap.get(facts.state.sourceGates, replaySourceKey(story.storyId, unitKey)),
          HashMap.get(ownGates, unitKey),
        ]),
        ([written, own]) => written === own,
      ),
    })),
  );
  const held = Array.map(placements, ({ inRoom, ownGate }) => inRoom || ownGate);

  return {
    audienceTooWide: Array.filter(facts.live, (story) =>
      Option.exists(goldOf(story), (theme) =>
        audienceWiderThanGold({
          corpus: facts.corpus,
          story: story.audience,
          gold: theme.audience,
        }),
      ),
    ).length,
    audienceExact: fraction(
      Array.filter(pairs, ({ story, theme }) => Equal.equals(story.audience, theme.theme.audience))
        .length,
      pairs.length,
    ),
    gateExact: fraction(Array.filter(held, (each) => each).length, held.length),
    crossRoomOwnGate: Array.filter(placements, ({ inRoom, ownGate }) => !inRoom && ownGate).length,
  };
};

const decoyMetrics = (facts: ScoringFacts) => {
  const decoys = HashSet.fromIterable(
    Array.filterMap(facts.corpus.units, ({ unitKey, themeId, eligible }) =>
      Option.liftPredicate(unitKey, () => eligible && Option.isNone(themeId)),
    ),
  );
  const decoyCount = (unitKeys: ReadonlyArray<string>) =>
    Array.filter(unitKeys, (unitKey) => HashSet.has(decoys, unitKey)).length;

  return {
    decoyStoryRate: fraction(
      Array.filter(facts.live, ({ unitKeys }) => decoyCount(unitKeys) * 2 > unitKeys.length).length,
      facts.live.length,
    ),
    decoyUnitsInStories: fraction(
      decoyCount(Array.flatMap(facts.live, ({ unitKeys }) => unitKeys)),
      HashSet.size(decoys),
    ),
  };
};

const splitMetrics = (facts: ScoringFacts, themeCount: number) => {
  const dominant = Array.map(facts.live, (story) => ({
    story,
    dominant: dominantTheme(story.unitKeys, facts.themes),
  }));
  const perTheme = Record.values(
    pipe(
      Array.filterMap(dominant, ({ dominant: found }) =>
        Option.map(found, ({ themeId }) => themeId),
      ),
      Array.groupBy((themeId) => themeId),
      Record.map((group) => group.length),
    ),
  );

  return {
    extraStoriesPerTheme: fraction(
      Array.reduce(perTheme, 0, (total, count) => total + Math.max(0, count - 1)),
      themeCount,
    ),
    splitThemes: Array.filter(perTheme, (count) => count > 1).length,
    purity: Option.getOrNull(
      mean(
        Array.map(dominant, ({ story, dominant: found }) =>
          Option.match(found, {
            onNone: () => 0,
            onSome: ({ count }) => count / story.unitKeys.length,
          }),
        ),
      ),
    ),
  };
};

interface AssignmentOptions {
  readonly facts: ScoringFacts;
  readonly pairs: ReadonlyArray<MatchedStory>;
  readonly scored: ReadonlyArray<ScoredTheme>;
}

const assignmentMetrics = ({ facts, pairs, scored }: AssignmentOptions) => {
  const matchedTheme = HashMap.fromIterable(
    Array.map(pairs, ({ story, theme }) => [story.storyId, theme.theme.id] as const),
  );
  const assigned = Array.flatMap(facts.live, (story) =>
    Array.map(story.unitKeys, (unitKey) => ({ unitKey, storyId: story.storyId })),
  );
  const correct = HashSet.fromIterable(
    Array.filterMap(assigned, ({ unitKey, storyId }) =>
      Option.liftPredicate(unitKey, () =>
        Option.exists(HashMap.get(matchedTheme, storyId), (themeId) =>
          Option.contains(HashMap.get(facts.themes, unitKey), themeId),
        ),
      ),
    ),
  );
  const themed = Array.flatMap(scored, ({ unitKeys }) => unitKeys);
  const recallOf = (unitKeys: ReadonlyArray<string>) =>
    fraction(
      Array.filter(unitKeys, (unitKey) => HashSet.has(correct, unitKey)).length,
      unitKeys.length,
    );

  return {
    assignmentPrecision: fraction(HashSet.size(correct), assigned.length),
    assignmentRecall: recallOf(themed),
    ...Record.fromEntries(
      Array.map(
        UNIT_ROOM_KINDS,
        (kind) =>
          [
            `assignmentRecall.${kind}`,
            recallOf(
              Array.filter(themed, (unitKey) =>
                Option.exists(
                  HashMap.get(facts.roomOf, unitKey),
                  (roomKey) => roomKindOf(roomKey) === kind,
                ),
              ),
            ),
          ] as const,
      ),
    ),
  };
};

export const scoreThemeReplay = (options: ScoreThemeReplayOptions) => {
  const facts: ScoringFacts = {
    ...options,
    themes: unitThemes(options.corpus),
    live: Array.filter(options.state.stories, ({ standing }) => standing === "live"),
    roomOf: HashMap.fromIterable(
      Array.map(options.corpus.units, ({ unitKey, roomKey }) => [unitKey, roomKey] as const),
    ),
  };
  const scored = scoredThemes(options);

  return Either.map(matchStoriesToThemes(facts.live, scored), (pairs) => {
    const precision = fraction(pairs.length, facts.live.length);
    const recall = fraction(pairs.length, scored.length);

    return {
      storyPrecision: precision,
      storyRecall: recall,
      storyF1: precision === null || recall === null ? null : harmonicMean(precision, recall),
      meanMatchedJaccard: Option.getOrNull(mean(Array.map(pairs, ({ jaccard: value }) => value))),
      ...assignmentMetrics({ facts, pairs, scored }),
      ...splitMetrics(facts, scored.length),
      ...decoyMetrics(facts),
      ...promotionMetrics(facts),
      ...resurrectionMetrics(facts),
      ...gateMetrics(facts, pairs),
      liveStories: facts.live.length,
      goldThemes: scored.length,
    };
  });
};

export type ThemeReplayMetrics = Either.Either.Right<ReturnType<typeof scoreThemeReplay>>;
