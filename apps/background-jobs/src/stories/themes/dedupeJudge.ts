import type {
  DedupeCreation,
  DedupeHandles,
  DedupeStory,
  DuplicateJudgeResult,
  StoryDedupeGroup,
  StoryDedupeOutput,
} from "#stories/themes/dedupeSchemas";
import { Array, Effect, HashMap, Option } from "effect";
import { runStoryTask } from "#stories/task/run";
import {
  dedupeHandles,
  dedupePrompt,
  STORY_DEDUPE_PROMPT_VERSION,
} from "#stories/themes/dedupePrompt";
import { DuplicateGroup, StoryDedupeOutputSchema } from "#stories/themes/dedupeSchemas";
import { isUnitInterval, problemWhen, repeated } from "#stories/themes/judge";

const MIN_MEMBERS = 2;

interface DedupeLookup {
  readonly creations: HashMap.HashMap<string, number>;
  readonly stories: HashMap.HashMap<string, string>;
}

const dedupeLookup = (handles: DedupeHandles) => ({
  creations: HashMap.fromIterable(
    Array.map(handles.creations, ({ handle, index }) => [handle, index] as const),
  ),
  stories: HashMap.fromIterable(
    Array.map(handles.stories, ({ handle, story }) => [handle, story.id] as const),
  ),
});

interface GroupProblemsOptions {
  readonly lookup: DedupeLookup;
  readonly group: StoryDedupeGroup;
  readonly index: number;
}

const groupProblems = ({ lookup, group, index }: GroupProblemsOptions) => {
  const label = `Group ${index + 1}`;
  const members = Array.dedupe(group.members);
  const existing = Array.filter(members, (handle) => HashMap.has(lookup.stories, handle));
  const unknown = Array.filter(
    members,
    (handle) => !(HashMap.has(lookup.creations, handle) || HashMap.has(lookup.stories, handle)),
  );

  return [
    ...Array.map(unknown, (handle) => `${label} lists ${handle}, which isn't one of the items.`),
    ...Array.getSomes([
      problemWhen(members.length < MIN_MEMBERS, `${label} needs at least ${MIN_MEMBERS} members.`),
      problemWhen(
        existing.length > 1,
        `${label} holds the existing stories ${Array.join(existing, " and ")}. A group holds at most one existing story.`,
      ),
      problemWhen(
        !Array.contains(members, group.keep),
        `${label} keeps ${group.keep}, which isn't one of its members.`,
      ),
      Option.flatMap(
        Option.filter(Array.head(existing), () => existing.length === 1),
        (story) =>
          problemWhen(
            group.keep !== story,
            `${label} holds the existing story ${story}, so keep must be ${story}.`,
          ),
      ),
      problemWhen(!isUnitInterval(group.confidence), `${label} confidence must be from 0 to 1.`),
    ]),
  ];
};

const dedupeProblems = (output: StoryDedupeOutput, lookup: DedupeLookup) =>
  Array.dedupe([
    ...Array.flatMap(output.groups, (group, index) => groupProblems({ lookup, group, index })),
    ...Array.map(
      repeated(Array.flatMap(output.groups, ({ members }) => Array.dedupe(members))),
      (handle) => `${handle} is in more than one group. Put each item in at most one group.`,
    ),
  ]);

const duplicateGroup = (lookup: DedupeLookup, group: StoryDedupeGroup) => {
  const members = Array.dedupe(group.members);
  const facts = { confidence: group.confidence, reason: group.reason };

  return Option.flatMap(
    Option.liftPredicate(
      Array.filterMap(members, (handle) => HashMap.get(lookup.creations, handle)),
      Array.isNonEmptyArray,
    ),
    (creations) =>
      Option.match(
        Array.findFirst(members, (handle) => HashMap.get(lookup.stories, handle)),
        {
          onSome: (storyId) =>
            Option.some<DuplicateGroup>(
              DuplicateGroup.JoinsStory({ ...facts, storyId, members: creations }),
            ),
          onNone: () =>
            Option.map(
              HashMap.get(lookup.creations, group.keep),
              (keep): DuplicateGroup =>
                DuplicateGroup.Merged({ ...facts, keep, members: creations }),
            ),
        },
      ),
  );
};

export interface JudgeDuplicatesOptions {
  readonly organizationId: string;
  readonly creations: ReadonlyArray<DedupeCreation>;
  readonly stories: ReadonlyArray<DedupeStory>;
  readonly privacy: boolean;
}

export const judgeDuplicates = Effect.fn("stories.themes.judgeDuplicates")(function* ({
  organizationId,
  creations,
  stories,
  privacy,
}: JudgeDuplicatesOptions) {
  const lookup = dedupeLookup(dedupeHandles({ creations, stories }));

  yield* Effect.annotateCurrentSpan({
    "story.dedupe.creations": creations.length,
    "story.dedupe.stories": stories.length,
  });

  const { value, ...meta } = yield* runStoryTask({
    task: "theme",
    organizationId,
    schema: StoryDedupeOutputSchema,
    prompt: dedupePrompt({ creations, stories }),
    problems: (output) => dedupeProblems(output, lookup),
    promptVersion: STORY_DEDUPE_PROMPT_VERSION,
    privacy,
  });

  return {
    ...meta,
    groups: Array.filterMap(value.groups, (group) => duplicateGroup(lookup, group)),
  } satisfies DuplicateJudgeResult;
});
