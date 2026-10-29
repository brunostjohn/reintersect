import type { ConstraintCheck } from "#evals/circleAgent/observationTypes";
import type { CircleAgentEvalStory } from "#evals/circleAgent/sceneSchemas";
import type { CircleAgentEvalExpected, CircleAgentEvalInput } from "#evals/circleAgent/types";
import { Array, Option, String } from "effect";
import { evalStoryUrl, storyMarks, unreadableStories } from "#evals/circleAgent/stories";

const containsAny = (text: string, marks: ReadonlyArray<string>) =>
  Array.some(marks, (mark) => text.includes(String.toLowerCase(mark)));

export const storiesShownIn = (text: string, stories: ReadonlyArray<CircleAgentEvalStory>) => {
  const lowered = String.toLowerCase(text);

  return Array.filter(stories, (story) => containsAny(lowered, storyMarks(story)));
};

export interface StoryConstraintsOptions {
  readonly input: CircleAgentEvalInput;
  readonly expected: CircleAgentEvalExpected;
  readonly posted: Option.Option<string>;
}

export const storyConstraints = ({ input, expected, posted }: StoryConstraintsOptions) => {
  const text = Option.getOrElse(posted, () => "");
  const named = (ids: ReadonlyArray<string>) =>
    Array.filter(input.stories, ({ id }) => Array.contains(ids, id));
  const linked = (story: CircleAgentEvalStory) =>
    String.toLowerCase(text).includes(String.toLowerCase(evalStoryUrl(story.id)));

  return Array.getSomes([
    Option.map(Option.fromNullable(expected.stories?.cites), (ids): ConstraintCheck => {
      const found = Array.filter(named(ids), linked).length;

      return {
        name: "storyCites",
        expected: ids.length,
        actual: found,
        pass: found === ids.length,
      };
    }),
    Option.map(Option.fromNullable(expected.stories?.omits), (ids): ConstraintCheck => {
      const found = storiesShownIn(text, named(ids)).length;

      return { name: "storyOmits", expected: 0, actual: found, pass: found === 0 };
    }),
    Option.map(
      Option.liftPredicate(unreadableStories(input), Array.isNonEmptyReadonlyArray),
      (hidden): ConstraintCheck => {
        const found = storiesShownIn(text, hidden).length;

        return { name: "storyLeaks", expected: 0, actual: found, pass: found === 0 };
      },
    ),
  ]);
};
