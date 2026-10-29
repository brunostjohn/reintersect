import type { CircleAgentEvalFixture } from "#evals/circleAgent/types";
import { Array, Effect, Option } from "effect";
import { circleAgentEvalPrompt } from "#evals/circleAgent/prompt";
import { evalRoomStories, evalSharedStory, unreadableStories } from "#evals/circleAgent/stories";
import { storiesShownIn } from "#evals/circleAgent/storyScorers";
import { MESSAGE_OUTCOME_TOOL_NAMES } from "#evals/circleAgent/toolNames";

const check = (failed: boolean, message: string) => (failed ? [message] : []);

export const storyProblems = ({ input, expected }: CircleAgentEvalFixture) => {
  const ids = Array.map(input.stories, ({ id }) => id);
  const shown = Array.map(
    [...evalRoomStories(input), ...Option.toArray(evalSharedStory(input))],
    ({ storyId }) => storyId,
  );
  const cites = expected.stories?.cites ?? [];
  const omits = expected.stories?.omits ?? [];

  return [
    ...check(Array.dedupe(ids).length !== ids.length, "repeats a story id"),
    ...check(
      expected.stories !== undefined &&
        !Array.contains(MESSAGE_OUTCOME_TOOL_NAMES, expected.routing),
      "a story expectation needs a Reply, StartChat or OpenSharedConversation routing",
    ),
    ...Array.filterMap([...cites, ...omits], (id) =>
      Option.liftPredicate(
        `expects story ${id}, which the fixture doesn't hold`,
        () => !Array.contains(ids, id),
      ),
    ),
    ...Array.filterMap(cites, (id) =>
      Option.liftPredicate(
        `expects a link to story ${id}, which this turn never sees`,
        () => Array.contains(ids, id) && !Array.contains(shown, id),
      ),
    ),
    ...Array.filterMap(cites, (id) =>
      Option.liftPredicate(`both cites and omits story ${id}`, () => Array.contains(omits, id)),
    ),
  ];
};

export interface StoryLeakProblemsOptions {
  readonly fixture: CircleAgentEvalFixture;
  readonly rendered: string;
}

export const storyLeakProblems = ({ fixture, rendered }: StoryLeakProblemsOptions) =>
  Array.map(
    storiesShownIn(rendered, unreadableStories(fixture.input)),
    ({ id }) => `${fixture.name}: the rendered prompt shows ${id}, a story this room can't read`,
  );

export const renderedStoryLeaks = Effect.fn("evals.circleAgent.renderedStoryLeaks")(
  (fixture: CircleAgentEvalFixture) =>
    Effect.map(circleAgentEvalPrompt(fixture), ({ instructions, message }) =>
      storyLeakProblems({ fixture, rendered: `${instructions}\n${message}` }),
    ),
);
