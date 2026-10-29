import type { AssignJudgeInput, AssignJudgeStory } from "./types.ts";
import { Array, Effect, HashMap, Option, Schema } from "effect";
import { runStoryTask } from "#stories/task/run";
import { atLeast } from "./decide.ts";
import {
  assignJudgeHandles,
  assignJudgePrompt,
  STORY_ASSIGN_PROMPT_VERSION,
} from "./judgePrompt.ts";
import { STORY_ASSIGN_JUDGE_CONFIDENCE } from "./thresholds.ts";

const StoryAssignJudgeOutputSchema = Schema.Struct({
  story: Schema.NullOr(Schema.String).annotations({
    description: "The id of the listed story the activity continues, such as s2; null when none",
  }),
  confidence: Schema.Number.annotations({ description: "How sure you are, from 0 to 1" }),
  reason: Schema.String.annotations({ description: "Why, in at most 25 words" }),
});

type StoryAssignJudgeOutput = typeof StoryAssignJudgeOutputSchema.Type;

const assignJudgeProblems = (
  output: StoryAssignJudgeOutput,
  stories: HashMap.HashMap<string, AssignJudgeStory>,
) =>
  Array.getSomes([
    Option.liftPredicate(
      `The answer names story ${output.story}, which isn't one of the listed stories.`,
      () => output.story !== null && !HashMap.has(stories, output.story),
    ),
    Option.liftPredicate(
      "confidence must be from 0 to 1.",
      () => output.confidence < 0 || output.confidence > 1,
    ),
  ]);

export interface JudgeAssignmentOptions {
  readonly organizationId: string;
  readonly input: AssignJudgeInput;
  readonly privacy: boolean;
}

export const judgeAssignment = Effect.fn("stories.assign.judge")(function* ({
  organizationId,
  input,
  privacy,
}: JudgeAssignmentOptions) {
  const stories = HashMap.fromIterable(
    Array.map(assignJudgeHandles(input.stories), ({ handle, story }) => [handle, story] as const),
  );

  yield* Effect.annotateCurrentSpan({ "story.assign.stories": input.stories.length });

  const { value, ...meta } = yield* runStoryTask({
    task: "assign",
    organizationId,
    schema: StoryAssignJudgeOutputSchema,
    prompt: assignJudgePrompt(input),
    problems: (output) => assignJudgeProblems(output, stories),
    promptVersion: STORY_ASSIGN_PROMPT_VERSION,
    privacy,
  });
  const storyId = Option.map(
    Option.flatMap(Option.fromNullable(value.story), (handle) => HashMap.get(stories, handle)),
    ({ id }) => id,
  );

  return {
    ...meta,
    storyId,
    assigned: Option.filter(storyId, () =>
      atLeast(value.confidence, STORY_ASSIGN_JUDGE_CONFIDENCE),
    ),
    confidence: value.confidence,
    reason: value.reason,
  };
});
