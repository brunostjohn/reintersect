import type { StoriesCorpus, UnitEmbeddings } from "#evals/stories/corpus/types";
import type { ReplayState, ReplayStory } from "#evals/stories/themes/types";
import type { DetectionRoom, StoryCreationCandidate } from "#stories/themes/types";
import { StoryAudience } from "@reintersect/effect/schema";
import { Array, HashMap, Option, Order, pipe, Record } from "effect";
import { recordEvent } from "#evals/stories/themes/apply";
import { recordSourceGates, replaySourceKey } from "#evals/stories/themes/sources";
import { roomCandidates } from "#evals/stories/themes/state";
import { promotionTarget } from "#stories/themes/match";
import { roomAudience } from "#stories/themes/room";

export const unitThemes = (corpus: StoriesCorpus) =>
  HashMap.fromIterable(
    Array.filterMap(corpus.units, ({ unitKey, themeId }) =>
      Option.map(themeId, (id) => [unitKey, id] as const),
    ),
  );

export interface DominantTheme {
  readonly themeId: string;
  readonly count: number;
}

const byCountThenId = Order.combine(
  Order.mapInput(Order.reverse(Order.number), ({ count }: DominantTheme) => count),
  Order.mapInput(Order.string, ({ themeId }: DominantTheme) => themeId),
);

export const dominantTheme = (
  unitKeys: ReadonlyArray<string>,
  themes: HashMap.HashMap<string, string>,
) =>
  pipe(
    Array.filterMap(unitKeys, (unitKey) => HashMap.get(themes, unitKey)),
    Array.groupBy((themeId) => themeId),
    Record.toEntries,
    Array.map(([themeId, members]): DominantTheme => ({ themeId, count: members.length })),
    Array.sort(byCountThenId),
    Array.head,
  );

export interface CreateReplayStoriesOptions {
  readonly room: DetectionRoom;
  readonly week: number;
  readonly creations: ReadonlyArray<StoryCreationCandidate>;
}

const storyIdOf = (week: number, ordinal: number) =>
  `story-w${String(week).padStart(2, "0")}-${String(ordinal).padStart(3, "0")}`;

export const createReplayStories = (
  state: ReplayState,
  { room, week, creations }: CreateReplayStoriesOptions,
) => {
  const created = Array.map(creations, (candidate, index): ReplayStory => {
    const unitKeys = Array.map(candidate.units, ({ unitKey }) => unitKey);

    return {
      storyId: storyIdOf(week, state.stories.length + index + 1),
      roomKey: room.roomKey,
      audience: roomAudience(room.gate),
      title: candidate.title,
      emoji: candidate.emoji,
      standing: "live",
      unitKeys,
      createdWeek: week,
      createdUnitKeys: unitKeys,
    };
  });
  const where = { roomKey: room.roomKey, week };
  const grown: ReplayState = { ...state, stories: [...state.stories, ...created] };

  return Array.reduce(Array.zip(created, creations), grown, (current, [story, { units }]) =>
    recordEvent(recordSourceGates(current, { storyId: story.storyId, units }), {
      ...where,
      kind: "created",
      storyId: story.storyId,
      unitKeys: story.unitKeys,
    }),
  );
};

export interface PromoteReplayRoomOptions {
  readonly corpus: StoriesCorpus;
  readonly room: DetectionRoom;
  readonly week: number;
  readonly embeddings: UnitEmbeddings;
}

interface MergeIntoOptions {
  readonly sourceId: string;
  readonly targetId: string;
}

const mergeInto = (state: ReplayState, { sourceId, targetId }: MergeIntoOptions) => {
  const source = Array.findFirst(state.stories, ({ storyId }) => storyId === sourceId);
  const moved = Option.match(source, { onNone: () => [], onSome: ({ unitKeys }) => unitKeys });
  const movedGates = Array.filterMap(moved, (unitKey) =>
    Option.map(
      HashMap.get(state.sourceGates, replaySourceKey(sourceId, unitKey)),
      (gate) => [replaySourceKey(targetId, unitKey), gate] as const,
    ),
  );

  return {
    ...state,
    sourceGates: Array.reduce(movedGates, state.sourceGates, (gates, [key, gate]) =>
      HashMap.set(gates, key, gate),
    ),
    stories: Array.map(state.stories, (story) => {
      if (story.storyId === sourceId) return { ...story, standing: "merged" as const };
      if (story.storyId === targetId) {
        return { ...story, unitKeys: Array.dedupe([...story.unitKeys, ...moved]) };
      }

      return story;
    }),
  };
};

export const promoteReplayRoom = (
  state: ReplayState,
  { corpus, room, week, embeddings }: PromoteReplayRoomOptions,
) => {
  const candidates = roomCandidates({ corpus, state, roomGate: room.gate, embeddings });
  const live = Array.filter(candidates, ({ state: standing }) => standing === "live");
  const workspaceStories = Array.filter(live, ({ audience }) =>
    StoryAudience.$is("Workspace")(audience),
  );
  const roomStories = Array.filter(live, ({ audience }) =>
    StoryAudience.$match(audience, {
      Workspace: () => false,
      Gated: ({ gate }) => Option.contains(room.gate, gate),
    }),
  );

  return Array.reduce(roomStories, state, (current, story) =>
    Option.match(promotionTarget({ story, workspaceStories }), {
      onNone: () => current,
      onSome: ({ storyId: targetId }) => {
        const merged = mergeInto(current, { sourceId: story.storyId, targetId });

        return {
          ...merged,
          events: Array.append(merged.events, {
            kind: "promoted" as const,
            week,
            roomKey: room.roomKey,
            storyId: story.storyId,
            targetStoryId: targetId,
            unitKeys: Array.fromIterable(story.activeUnitKeys),
          }),
        };
      },
    }),
  );
};

export interface DismissDesignatedOptions {
  readonly themes: HashMap.HashMap<string, string>;
  readonly week: number;
  readonly themeId: string;
}

const byCreation = Order.combine(
  Order.mapInput(Order.number, ({ createdWeek }: ReplayStory) => createdWeek),
  Order.mapInput(Order.string, ({ storyId }: ReplayStory) => storyId),
);

export const dismissDesignatedStory = (
  state: ReplayState,
  { themes, week, themeId }: DismissDesignatedOptions,
) => {
  const alreadyDismissed = Array.some(state.events, ({ kind }) => kind === "dismissed");
  const target = pipe(
    state.stories,
    Array.filter(
      (story) =>
        story.standing === "live" &&
        Option.exists(
          dominantTheme(story.unitKeys, themes),
          (dominant) => dominant.themeId === themeId,
        ),
    ),
    Array.sort(byCreation),
    Array.head,
    Option.filter(() => !alreadyDismissed),
  );

  return Option.match(target, {
    onNone: () => state,
    onSome: (story) =>
      recordEvent(
        {
          ...state,
          stories: Array.map(state.stories, (each) =>
            each.storyId === story.storyId ? { ...each, standing: "dismissed" as const } : each,
          ),
        },
        { kind: "dismissed", roomKey: story.roomKey, week, storyId: story.storyId, unitKeys: [] },
      ),
  });
};
