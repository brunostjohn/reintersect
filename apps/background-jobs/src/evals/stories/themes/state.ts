import type { StoriesCorpus, UnitEmbeddings } from "#evals/stories/corpus/types";
import type { ReplayState, ReplayStory } from "#evals/stories/themes/types";
import type { CandidateStory, SourceLabel, UnitMembership } from "#stories/assign/types";
import type { ThemeJudgeStory } from "#stories/themes/judgeSchemas";
import type { DetectionRoom } from "#stories/themes/types";
import type { StoryUnitDraft } from "#stories/units/types";
import {
  ParsedStoryGate,
  parseStoryGate,
  STORY_UNGATED_KEY,
  StoryAudience,
  type StoryGate,
} from "@reintersect/effect/schema";
import { Array, HashMap, HashSet, Option, Order, pipe, String } from "effect";
import { gateReaders } from "#evals/stories/corpus/readers";
import { meanVector } from "#stories/themes/match";

const RECENT_SOURCE_TITLES = 5;

export const EMPTY_REPLAY_STATE: ReplayState = {
  stories: [],
  judgements: HashMap.empty(),
  events: [],
  calls: [],
  checks: [],
  sourceGates: HashMap.empty(),
};

export const storyCentroid = (story: ReplayStory, embeddings: UnitEmbeddings) =>
  meanVector(Array.filterMap(story.unitKeys, (unitKey) => HashMap.get(embeddings, unitKey)));

export const visibleStories = (state: ReplayState) =>
  Array.filter(state.stories, ({ standing }) => standing !== "merged");

export const storyMemberships = (state: ReplayState, embeddings: UnitEmbeddings) =>
  Array.reduce(
    visibleStories(state),
    HashMap.empty<string, ReadonlyArray<UnitMembership>>(),
    (memberships, story) => {
      const membership: UnitMembership = {
        storyId: story.storyId,
        standing: story.standing,
        centroid: storyCentroid(story, embeddings),
      };

      return Array.reduce(story.unitKeys, memberships, (byUnit, unitKey) =>
        HashMap.set(
          byUnit,
          unitKey,
          Array.append(
            Option.getOrElse(HashMap.get(byUnit, unitKey), () => []),
            membership,
          ),
        ),
      );
    },
  );

export interface WithReplayStateOptions {
  readonly room: DetectionRoom;
  readonly state: ReplayState;
  readonly embeddings: UnitEmbeddings;
}

export const withReplayState = ({ room, state, embeddings }: WithReplayStateOptions) => {
  const memberships = storyMemberships(state, embeddings);
  const membershipsOf = (unitKey: string) =>
    Option.getOrElse(HashMap.get(memberships, unitKey), () => []);

  return {
    ...room,
    units: HashMap.map(room.units, (entry, unitKey) => ({
      ...entry,
      unit: { ...entry.unit, memberships: membershipsOf(unitKey) },
      judgement: HashMap.get(state.judgements, unitKey),
    })),
    meta: HashMap.map(room.meta, (meta, unitKey) => ({
      ...meta,
      assigned: Array.isNonEmptyReadonlyArray(membershipsOf(unitKey)),
    })),
  } satisfies DetectionRoom;
};

const readsThroughCircles = (gate: StoryGate) =>
  ParsedStoryGate.$match(parseStoryGate(gate), {
    Circle: () => false,
    Pair: () => true,
    AgentChat: () => true,
    Member: () => false,
  });

interface CircleHoldsReadersOptions {
  readonly corpus: StoriesCorpus;
  readonly gate: StoryGate;
  readonly readers: ReadonlyArray<string>;
}

const circleHoldsReaders = ({ corpus, gate, readers }: CircleHoldsReadersOptions) => {
  const circleReaders = gateReaders(corpus, gate);

  return (
    ParsedStoryGate.$is("Circle")(parseStoryGate(gate)) &&
    Array.isNonEmptyReadonlyArray(readers) &&
    Array.every(readers, (memberId) => Array.contains(circleReaders, memberId))
  );
};

export interface RoomCandidatesOptions {
  readonly corpus: StoriesCorpus;
  readonly state: ReplayState;
  readonly roomGate: Option.Option<StoryGate>;
  readonly embeddings: UnitEmbeddings;
}

const offeredTo = ({ corpus, roomGate }: RoomCandidatesOptions, story: ReplayStory) =>
  StoryAudience.$match(story.audience, {
    Workspace: () => true,
    Gated: ({ gate }) =>
      Option.contains(roomGate, gate) ||
      Option.exists(Option.filter(roomGate, readsThroughCircles), (personal) =>
        circleHoldsReaders({ corpus, gate, readers: gateReaders(corpus, personal) }),
      ),
  });

export const roomCandidates = (options: RoomCandidatesOptions) =>
  Array.filterMap(visibleStories(options.state), (story) =>
    Option.liftPredicate(
      {
        storyId: story.storyId,
        state: story.standing,
        audience: story.audience,
        activeUnitKeys: HashSet.fromIterable(story.unitKeys),
        removedUnitKeys: HashSet.empty<string>(),
        centroid: storyCentroid(story, options.embeddings),
      } satisfies CandidateStory,
      () => offeredTo(options, story),
    ),
  );

export interface ReplayJudgeStoriesOptions {
  readonly state: ReplayState;
  readonly roomGate: Option.Option<StoryGate>;
  readonly drafts: HashMap.HashMap<string, StoryUnitDraft>;
  readonly labels: HashMap.HashMap<string, SourceLabel>;
  readonly storyIds: ReadonlyArray<string>;
}

const byRecentSource = Order.combine(
  Order.mapInput(Order.reverse(Order.number), (draft: StoryUnitDraft) =>
    draft.lastActivityAt.getTime(),
  ),
  Order.mapInput(Order.reverse(Order.string), (draft: StoryUnitDraft) => draft.sourceKey),
);

export const replayJudgeStories = ({
  state,
  roomGate,
  drafts,
  labels,
  storyIds,
}: ReplayJudgeStoriesOptions) => {
  const gateKeys = [STORY_UNGATED_KEY, ...Option.toArray(roomGate)];
  const wanted = HashSet.fromIterable(storyIds);

  return Array.filterMap(visibleStories(state), (story) =>
    Option.liftPredicate(
      {
        id: story.storyId,
        title: story.title,
        emoji: Option.filter(Option.fromNullable(story.emoji), String.isNonEmpty),
        now: Option.none(),
        phase: "discussing",
        recentSourceTitles: pipe(
          Array.filterMap(story.unitKeys, (unitKey) => HashMap.get(drafts, unitKey)),
          Array.filter(({ gateKey }) => Array.contains(gateKeys, gateKey)),
          Array.sort(byRecentSource),
          Array.take(RECENT_SOURCE_TITLES),
          Array.filterMap(({ sourceKey }) => HashMap.get(labels, sourceKey)),
          Array.map(({ title }) => title),
        ),
        steers: [],
        dismissed: story.standing === "dismissed",
      } satisfies ThemeJudgeStory,
      () => HashSet.has(wanted, story.storyId),
    ),
  );
};
