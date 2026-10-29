import type {
  JudgedClusterOptions,
  MatchedClusterOptions,
  ReplayEvent,
  ReplayEventKind,
  ReplayState,
} from "#evals/stories/themes/types";
import type { CascadeUnit } from "#stories/assign/types";
import type { DetectionRoom, StoryCreationCandidate } from "#stories/themes/types";
import { Array, HashMap, HashSet, Option, pipe } from "effect";
import { recordSourceGates } from "#evals/stories/themes/sources";
import { creationFrom } from "#stories/themes/creations";
import { ThemeJudgeSplit, ThemeJudgeVerdict } from "#stories/themes/judgeSchemas";
import { ClusterMatch } from "#stories/themes/types";

export interface JudgedOutcome {
  readonly state: ReplayState;
  readonly creations: ReadonlyArray<StoryCreationCandidate>;
}

interface RecordOptions {
  readonly kind: ReplayEventKind;
  readonly roomKey: string;
  readonly week: number;
  readonly storyId: string | null;
  readonly unitKeys: ReadonlyArray<string>;
}

export const recordEvent = (state: ReplayState, options: RecordOptions): ReplayState => ({
  ...state,
  events: Array.append(state.events, {
    ...options,
    targetStoryId: null,
  } satisfies ReplayEvent),
});

export const freeUnits = (room: DetectionRoom, unitKeys: ReadonlyArray<string>) =>
  Array.filterMap(unitKeys, (unitKey) =>
    pipe(
      HashMap.get(room.units, unitKey),
      Option.map(({ unit }) => unit),
      Option.filter(({ memberships }) => !Array.isNonEmptyReadonlyArray(memberships)),
    ),
  );

interface PlaceOptions {
  readonly kind: "joined" | "absorbed";
  readonly roomKey: string;
  readonly week: number;
  readonly storyId: string;
  readonly units: ReadonlyArray<CascadeUnit>;
}

const place = (state: ReplayState, { units, storyId, ...options }: PlaceOptions) => {
  const unitKeys = Array.map(units, ({ unitKey }) => unitKey);

  if (!Array.isNonEmptyReadonlyArray(unitKeys)) return { state, placed: 0 };

  const placedState = recordSourceGates(
    {
      ...state,
      stories: Array.map(state.stories, (story) =>
        story.storyId === storyId
          ? { ...story, unitKeys: Array.dedupe([...story.unitKeys, ...unitKeys]) }
          : story,
      ),
    },
    { storyId, units },
  );

  return {
    state: recordEvent(placedState, { ...options, storyId, unitKeys }),
    placed: 1,
  };
};

export interface JoinReplayStoryOptions {
  readonly roomKey: string;
  readonly week: number;
  readonly storyId: string;
  readonly units: ReadonlyArray<CascadeUnit>;
}

export const joinReplayStory = (state: ReplayState, options: JoinReplayStoryOptions) =>
  place(state, { ...options, kind: "joined" }).state;

export interface ApplyMatchedClusterOptions extends MatchedClusterOptions {
  readonly match: ClusterMatch;
}

export const applyMatchedCluster = (
  state: ReplayState,
  { room, cluster, week, match }: ApplyMatchedClusterOptions,
) => {
  const units = freeUnits(room, cluster.unitKeys);
  const where = { roomKey: room.roomKey, week, units };

  return ClusterMatch.$match(match, {
    Join: ({ storyId }) => place(state, { ...where, kind: "joined", storyId }).state,
    Absorb: ({ storyId }) => place(state, { ...where, kind: "absorbed", storyId }).state,
    Judge: () => state,
  });
};

interface MarkOptions {
  readonly units: ReadonlyArray<CascadeUnit>;
  readonly unitCount: number;
  readonly judgedAt: Date;
}

const markJudged = (state: ReplayState, { units, unitCount, judgedAt }: MarkOptions) => ({
  ...state,
  judgements: Array.reduce(units, state.judgements, (judgements, { unitKey }) =>
    HashMap.set(judgements, unitKey, { unitCount, judgedAt }),
  ),
});

interface CreationOptions {
  readonly title: string;
  readonly emoji: string | null;
  readonly units: ReadonlyArray<CascadeUnit>;
}

interface Tally {
  readonly state: ReplayState;
  readonly placed: number;
  readonly marked: number;
  readonly creations: ReadonlyArray<StoryCreationCandidate>;
}

export const applyJudgedCluster = (
  state: ReplayState,
  { room, cluster, result, week, judgedAt }: JudgedClusterOptions,
): JudgedOutcome => {
  const outliers = HashSet.fromIterable(result.outlierIds);
  const free = freeUnits(room, cluster.unitKeys);
  const kept = Array.filter(free, ({ unitKey }) => !HashSet.has(outliers, unitKey));
  const where = { roomKey: room.roomKey, week };
  const mark = { units: free, unitCount: cluster.unitKeys.length, judgedAt };
  const start: Tally = { state, placed: 0, marked: 0, creations: [] };

  const creation = ({ title, emoji, units }: CreationOptions) =>
    result.thresholded
      ? Option.toArray(
          creationFrom({ meta: room.meta, title, emoji, confidence: result.confidence, units }),
        )
      : [];
  const placeInto = (current: Tally, options: Omit<PlaceOptions, "roomKey" | "week">): Tally => {
    const placed = place(current.state, { ...where, ...options });

    return { ...current, state: placed.state, placed: current.placed + placed.placed };
  };
  const marked = (kind: "oneOff" | "smallTalk"): Tally => ({
    ...start,
    state: recordEvent(markJudged(state, { ...mark, units: kept }), {
      ...where,
      kind,
      storyId: null,
      unitKeys: Array.map(kept, ({ unitKey }) => unitKey),
    }),
    marked: 1,
  });

  const splitTally = (current: Tally, split: ThemeJudgeSplit) => {
    const members = Array.filter(kept, ({ unitKey }) => Array.contains(split.unitIds, unitKey));

    return ThemeJudgeSplit.$match(split, {
      NewTheme: ({ title, emoji }) => ({
        ...current,
        creations: [...current.creations, ...creation({ title, emoji, units: members })],
      }),
      Absorbed: ({ storyId }) => placeInto(current, { kind: "absorbed", storyId, units: members }),
    });
  };

  const tally = ThemeJudgeVerdict.$match(result.verdict, {
    NewStory: ({ title, emoji }) =>
      Array.match(result.splits, {
        onEmpty: (): Tally => ({ ...start, creations: creation({ title, emoji, units: kept }) }),
        onNonEmpty: (splits) => Array.reduce(splits, start, splitTally),
      }),
    JoinsStory: ({ storyId }) =>
      result.thresholded ? placeInto(start, { kind: "joined", storyId, units: kept }) : start,
    Absorbed: ({ storyId }) =>
      result.thresholded ? placeInto(start, { kind: "absorbed", storyId, units: kept }) : start,
    OneOff: () => marked("oneOff"),
    SmallTalk: () => marked("smallTalk"),
  });

  const idle = tally.placed + tally.marked === 0 && !Array.isNonEmptyReadonlyArray(tally.creations);

  return {
    state: idle ? markJudged(tally.state, mark) : tally.state,
    creations: tally.creations,
  };
};
