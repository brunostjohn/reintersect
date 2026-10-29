import type {
  CandidateStory,
  CascadeUnit,
  DecideUnitOptions,
  ScoredStory,
  VotedStory,
  WindowSignal,
  WindowUrgency,
} from "./types.ts";
import { Array, type HashMap, HashSet, Option, Order, pipe, Record } from "effect";
import { audienceRoomKey, unitRoomKey } from "./rows.ts";
import {
  STORY_ASSIGN_CODING_SIMILAR_MARGIN,
  STORY_ASSIGN_CODING_SIMILAR_SCORE,
  STORY_ASSIGN_CROSS_ROOM_SIMILAR_SCORE,
  STORY_ASSIGN_JUDGE_LIFT,
  STORY_ASSIGN_JUDGE_STORIES,
  STORY_ASSIGN_JUDGE_VOTE,
  STORY_ASSIGN_REJUDGE_BELOW,
  STORY_ASSIGN_SIMILAR_LIFT,
  STORY_ASSIGN_SIMILAR_MARGIN,
  STORY_ASSIGN_SIMILAR_SCORE,
  STORY_SCORE_TOLERANCE,
  STORY_SINK_CENTROID_COSINE,
  STORY_SINK_OVERLAP,
} from "./thresholds.ts";
import { CascadeDecision } from "./types.ts";
import { crossNeighborhoodsOf, liftOf, neighborhoodOf, storyVoteOf, unitCosine } from "./vote.ts";

interface SinkMatch {
  readonly storyId: string;
  readonly vote: number;
  readonly cosine: number;
  readonly lift: Option.Option<number>;
}

const EXPLICIT_SCORE = 1;

const byVote = Order.combineAll([
  Order.mapInput(Order.reverse(Order.number), (story: VotedStory) => story.score),
  Order.mapInput(Order.reverse(Option.getOrder(Order.number)), (story: VotedStory) => story.lift),
  Order.mapInput(Order.string, (story: VotedStory) => story.storyId),
]);

const bySinkStrength = Order.combine(
  Order.mapInput(Order.reverse(Order.number), (match: SinkMatch) =>
    Math.max(match.vote, match.cosine),
  ),
  Order.mapInput(Order.string, (match: SinkMatch) => match.storyId),
);

const byStoryId = Order.mapInput(Order.string, (signal: WindowSignal) => signal.storyId);

export const atLeast = (value: number, floor: number) => value + STORY_SCORE_TOLERANCE >= floor;

const liftReaches = (lift: Option.Option<number>, floor: number) =>
  Option.exists(lift, (value) => atLeast(value, floor));

type StoryVote = (story: CandidateStory) => number;

interface VotesOptions {
  readonly unit: CascadeUnit;
  readonly voteOf: StoryVote;
  readonly stories: ReadonlyArray<CandidateStory>;
  readonly centroidMedians: HashMap.HashMap<string, number>;
}

const votesOf = ({ unit, voteOf, stories, centroidMedians }: VotesOptions) =>
  pipe(
    stories,
    Array.map(
      (story): VotedStory => ({
        storyId: story.storyId,
        score: voteOf(story),
        lift: liftOf({ unit, story, centroidMedians }),
        crossRoom: audienceRoomKey(story.audience) !== unitRoomKey(unit),
      }),
    ),
    Array.sort(byVote),
  );

const judgeOf = (stories: Array.NonEmptyReadonlyArray<ScoredStory>) => {
  const [first, ...rest] = Array.map(stories, ({ storyId, score }) => ({ storyId, score }));

  return CascadeDecision.Judge({
    candidates: [first, ...Array.take(rest, STORY_ASSIGN_JUDGE_STORIES - 1)],
  });
};

const explicitDecision = (linked: ReadonlyArray<ScoredStory>) =>
  Array.match(linked, {
    onEmpty: () => Option.none<CascadeDecision>(),
    onNonEmpty: (stories) =>
      Option.some(
        stories.length === 1
          ? CascadeDecision.Assign({
              storyId: Array.headNonEmpty(stories).storyId,
              score: EXPLICIT_SCORE,
              rule: "explicit",
            })
          : judgeOf(stories),
      ),
  });

const similarBarOf = (unit: CascadeUnit, crossRoom: boolean) => {
  const bar =
    unit.kind === "codingSession"
      ? { score: STORY_ASSIGN_CODING_SIMILAR_SCORE, margin: STORY_ASSIGN_CODING_SIMILAR_MARGIN }
      : { score: STORY_ASSIGN_SIMILAR_SCORE, margin: STORY_ASSIGN_SIMILAR_MARGIN };

  return crossRoom
    ? { ...bar, score: Math.max(bar.score, STORY_ASSIGN_CROSS_ROOM_SIMILAR_SCORE) }
    : bar;
};

const similarDecision = (unit: CascadeUnit, voted: ReadonlyArray<VotedStory>) =>
  Option.flatMap(Array.head(voted), ({ storyId, score, lift, crossRoom }) => {
    const bar = similarBarOf(unit, crossRoom);
    const runnerUp = Option.getOrElse(
      Option.map(Array.get(voted, 1), (story) => story.score),
      () => 0,
    );
    const centroidAgrees = Option.match(lift, {
      onNone: () => true,
      onSome: (value) => atLeast(value, STORY_ASSIGN_SIMILAR_LIFT),
    });

    return Option.liftPredicate(
      CascadeDecision.Assign({ storyId, score, rule: "similar" }),
      () => atLeast(score, bar.score) && atLeast(score - runnerUp, bar.margin) && centroidAgrees,
    );
  });

const sinkTakes = (match: SinkMatch, bestLive: number) => {
  const winsVote =
    atLeast(match.vote, STORY_SINK_OVERLAP) &&
    atLeast(match.vote - bestLive, STORY_ASSIGN_SIMILAR_MARGIN);
  const unclaimedNearCentroid =
    atLeast(match.cosine, STORY_SINK_CENTROID_COSINE) &&
    liftReaches(match.lift, STORY_ASSIGN_JUDGE_LIFT) &&
    !atLeast(bestLive, STORY_ASSIGN_JUDGE_VOTE);

  return winsVote || unclaimedNearCentroid;
};

interface SinkOptions {
  readonly unit: CascadeUnit;
  readonly voteOf: StoryVote;
  readonly dismissed: ReadonlyArray<CandidateStory>;
  readonly centroidMedians: HashMap.HashMap<string, number>;
  readonly bestLive: number;
}

const sinkDecision = ({ unit, voteOf, dismissed, centroidMedians, bestLive }: SinkOptions) =>
  pipe(
    dismissed,
    Array.map(
      (story): SinkMatch => ({
        storyId: story.storyId,
        vote: voteOf(story),
        cosine: Option.getOrElse(unitCosine(unit, story.centroid), () => 0),
        lift: liftOf({ unit, story, centroidMedians }),
      }),
    ),
    Array.filter((match) => sinkTakes(match, bestLive)),
    Array.sort(bySinkStrength),
    Array.head,
    Option.map(({ storyId, vote, cosine }) =>
      CascadeDecision.Absorb({ storyId, score: Math.max(vote, cosine) }),
    ),
  );

const fallbackDecision = (voted: ReadonlyArray<VotedStory>) =>
  Array.match(
    Array.filter(
      voted,
      ({ score, lift }) =>
        atLeast(score, STORY_ASSIGN_JUDGE_VOTE) || liftReaches(lift, STORY_ASSIGN_JUDGE_LIFT),
    ),
    { onEmpty: () => CascadeDecision.Pool(), onNonEmpty: judgeOf },
  );

const unassignedDecision = ({
  unit,
  edges,
  crossRooms,
  candidates,
  centroidMedians,
}: DecideUnitOptions) => {
  const open = Array.filter(
    candidates,
    ({ state, removedUnitKeys }) =>
      (state === "live" || state === "dismissed") && !HashSet.has(removedUnitKeys, unit.unitKey),
  );
  const [dismissed, live] = Array.partition(open, ({ state }) => state === "live");
  const neighborhood = neighborhoodOf(edges);
  const crossNeighborhoods = crossNeighborhoodsOf(unit, crossRooms);
  const voteOf = (story: CandidateStory) =>
    storyVoteOf({ neighborhood, crossNeighborhoods, story });
  const structuralKeys = Array.filterMap(edges, ({ unitKey, link }) =>
    Option.liftPredicate(unitKey, () => link === "structural"),
  );
  const linkedIds = HashSet.fromIterable(
    Array.filterMap(live, ({ storyId, activeUnitKeys }) =>
      Option.liftPredicate(storyId, () =>
        Array.some(structuralKeys, (unitKey) => HashSet.has(activeUnitKeys, unitKey)),
      ),
    ),
  );
  const voted = votesOf({ unit, voteOf, stories: live, centroidMedians });
  const bestLive = Option.getOrElse(
    Option.map(Array.head(voted), ({ score }) => score),
    () => 0,
  );

  return pipe(
    explicitDecision(Array.filter(voted, ({ storyId }) => HashSet.has(linkedIds, storyId))),
    Option.orElse(() => similarDecision(unit, voted)),
    Option.orElse(() => sinkDecision({ unit, voteOf, dismissed, centroidMedians, bestLive })),
    Option.getOrElse(() => fallbackDecision(voted)),
  );
};

export const decideUnit = (options: DecideUnitOptions) => {
  const { unit } = options;
  const liveIds = Array.filterMap(unit.memberships, ({ storyId, standing }) =>
    Option.liftPredicate(storyId, () => standing === "live"),
  );
  const held = Array.filter(
    unit.memberships,
    ({ standing }) => standing === "live" || standing === "dismissed",
  );

  if (!unit.eligible)
    return Array.isNonEmptyReadonlyArray(unit.memberships)
      ? CascadeDecision.Gone({ storyIds: liveIds })
      : CascadeDecision.Skip();

  if (Array.isNonEmptyReadonlyArray(held))
    return CascadeDecision.Keep({
      storyIds: liveIds,
      rejudge: Array.some(
        held,
        ({ standing, centroid }) =>
          standing === "live" &&
          Option.exists(
            unitCosine(unit, centroid),
            (centroidCosine) => !atLeast(centroidCosine, STORY_ASSIGN_REJUDGE_BELOW),
          ),
      ),
    });

  return unassignedDecision(options);
};

export const urgencyOf = (unit: CascadeUnit): WindowUrgency =>
  Array.isNonEmptyReadonlyArray(unit.triggers) ? "urgent" : "normal";

export const windowSignalsOf = (unit: CascadeUnit, decision: CascadeDecision) =>
  CascadeDecision.$match(decision, {
    Assign: ({ storyId }) => [{ storyId, urgency: urgencyOf(unit) }],
    Keep: ({ storyIds }) =>
      Array.map(storyIds, (storyId) => ({ storyId, urgency: urgencyOf(unit) })),
    Gone: ({ storyIds }) =>
      Array.map(storyIds, (storyId): WindowSignal => ({ storyId, urgency: "normal" })),
    Absorb: () => [],
    Pool: () => [],
    Judge: () => [],
    Skip: () => [],
  });

export const mergeWindowSignals = (signals: ReadonlyArray<WindowSignal>) =>
  pipe(
    Array.groupBy(signals, ({ storyId }) => storyId),
    Record.toEntries,
    Array.map(
      ([storyId, group]): WindowSignal => ({
        storyId,
        urgency: Array.some(group, ({ urgency }) => urgency === "urgent") ? "urgent" : "normal",
      }),
    ),
    Array.sort(byStoryId),
  );
