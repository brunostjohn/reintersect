import type { CandidateStory, CascadeUnit, SourceLabel } from "#stories/assign/types";
import type {
  DetectionRoom,
  SameRunCreations,
  StoryCreationCandidate,
  StoryDuplicateJoin,
} from "./types.ts";
import { Array, HashMap, HashSet, Option, Order, pipe } from "effect";
import { STORY_DEDUPE_MAX_SOURCES } from "#stories/themes/dedupePrompt";
import { DuplicateGroup } from "#stories/themes/dedupeSchemas";
import { mergeCreationGroup } from "./creations.ts";
import { judgeableStories } from "./judgeInput.ts";
import { byLatestActivity } from "./proposals.ts";

export const STORY_DEDUPE_UNIT_OVERLAP = 0.5;

export const STORY_DEDUPE_CONFIDENCE = 0.75;

const MIN_CREATIONS_TO_COMPARE = 2;

type Replacement = readonly [number, Option.Option<StoryCreationCandidate>];

interface GroupOutcome {
  readonly replaced: ReadonlyArray<Replacement>;
  readonly joins: ReadonlyArray<StoryDuplicateJoin>;
}

interface DuplicateCheckOptions {
  readonly creations: ReadonlyArray<StoryCreationCandidate>;
  readonly stories: ReadonlyArray<CandidateStory>;
}

export interface ApplyDuplicateGroupsOptions extends DuplicateCheckOptions {
  readonly groups: ReadonlyArray<DuplicateGroup>;
}

const unitKeysOf = ({ units }: StoryCreationCandidate) =>
  HashSet.fromIterable(Array.map(units, ({ unitKey }) => unitKey));

const sameUnit = (left: CascadeUnit, right: CascadeUnit) => left.unitKey === right.unitKey;

export const creationOverlap = (left: StoryCreationCandidate, right: StoryCreationCandidate) => {
  const leftKeys = unitKeysOf(left);
  const rightKeys = unitKeysOf(right);

  return (
    HashSet.size(HashSet.intersection(leftKeys, rightKeys)) /
    Math.min(HashSet.size(leftKeys), HashSet.size(rightKeys))
  );
};

export const mergeOverlappingCreations = (creations: ReadonlyArray<StoryCreationCandidate>) =>
  Array.reduce(creations, Array.empty<StoryCreationCandidate>(), (merged, creation) =>
    Option.match(
      Array.findFirstIndex(
        merged,
        (earlier) => creationOverlap(earlier, creation) >= STORY_DEDUPE_UNIT_OVERLAP,
      ),
      {
        onNone: () => Array.append(merged, creation),
        onSome: (index) =>
          Array.modify(merged, index, (earlier) => mergeCreationGroup([earlier, creation])),
      },
    ),
  );

export const creationSources = ({ units }: StoryCreationCandidate) =>
  Array.take(Array.sort(units, byLatestActivity), STORY_DEDUPE_MAX_SOURCES);

export const dedupeCreationOf = (
  creation: StoryCreationCandidate,
  labels: HashMap.HashMap<string, SourceLabel>,
) => ({
  title: creation.title,
  emoji: Option.fromNullable(creation.emoji),
  sourceCount: creation.units.length,
  sources: Array.filterMap(creationSources(creation), ({ unitKey }) =>
    Option.map(HashMap.get(labels, unitKey), ({ title, line }) => ({ title, line })),
  ),
});

export const liveRoomStories = (room: DetectionRoom) =>
  Array.filter(judgeableStories(room), ({ state }) => state === "live");

export const needsDuplicateCheck = ({ creations, stories }: DuplicateCheckOptions) =>
  creations.length >= MIN_CREATIONS_TO_COMPARE ||
  (Array.isNonEmptyReadonlyArray(creations) && Array.isNonEmptyReadonlyArray(stories));

const touchesRemoved = (story: CandidateStory, creation: StoryCreationCandidate) =>
  Array.some(creation.units, ({ unitKey }) => HashSet.has(story.removedUnitKeys, unitKey));

export const applyDuplicateGroups = ({
  creations,
  stories,
  groups,
}: ApplyDuplicateGroupsOptions) => {
  const outcomes = Array.map(
    Array.filter(groups, ({ confidence }) => confidence >= STORY_DEDUPE_CONFIDENCE),
    DuplicateGroup.$match({
      Merged: ({ keep, members }) =>
        pipe(
          Option.all({
            kept: Array.get(creations, keep),
            parts: Option.liftPredicate(
              Array.filterMap(members, (index) => Array.get(creations, index)),
              Array.isNonEmptyArray,
            ),
          }),
          Option.match({
            onNone: (): GroupOutcome => ({ replaced: [], joins: [] }),
            onSome: ({ kept, parts }): GroupOutcome => {
              const [first, ...rest] = Array.sort(members, Order.number);

              return {
                replaced: [
                  [
                    first,
                    Option.some({
                      ...mergeCreationGroup(parts),
                      title: kept.title,
                      emoji: kept.emoji,
                    }),
                  ],
                  ...Array.map(rest, (index): Replacement => [index, Option.none()]),
                ],
                joins: [],
              };
            },
          }),
        ),
      JoinsStory: ({ storyId, members, confidence }): GroupOutcome => {
        const joiners = Option.match(
          Array.findFirst(stories, (story) => story.storyId === storyId),
          {
            onNone: () => Array.empty<readonly [number, StoryCreationCandidate]>(),
            onSome: (story) =>
              Array.filterMap(members, (index) =>
                Option.map(
                  Option.filter(
                    Array.get(creations, index),
                    (creation) => !touchesRemoved(story, creation),
                  ),
                  (creation) => [index, creation] as const,
                ),
              ),
          },
        );
        const units = Array.dedupeWith(
          Array.flatMap(joiners, ([, creation]) => creation.units),
          sameUnit,
        );

        return {
          replaced: Array.map(joiners, ([index]): Replacement => [index, Option.none()]),
          joins: Option.toArray(
            Option.map(
              Option.liftPredicate(units, Array.isNonEmptyArray),
              (joined): StoryDuplicateJoin => ({ storyId, units: joined, score: confidence }),
            ),
          ),
        };
      },
    }),
  );
  const replaced = HashMap.fromIterable(Array.flatMap(outcomes, (outcome) => outcome.replaced));

  return {
    creations: Array.filterMap(creations, (creation, index) =>
      Option.getOrElse(HashMap.get(replaced, index), () => Option.some(creation)),
    ),
    joins: Array.flatMap(outcomes, (outcome) => outcome.joins),
  } satisfies SameRunCreations;
};
