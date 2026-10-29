import type { StoryParityReader } from "#storyAccess/parity/readers";
import type { StoryParityStory } from "#storyAccess/parity/stories";
import { Array } from "effect";
import { isCircleAgentReader } from "#circleAgent";
import {
  STORY_PARITY_READERS,
  STORY_PARITY_SESSIONS,
  STORY_PARITY_ZERO_REFUSED_READERS,
} from "#storyAccess/parity/readers";
import { STORY_PARITY_STORIES } from "#storyAccess/parity/stories";
import { storyAudienceGate } from "#storyAccess/rule";

export interface StoryParityExpectation {
  readonly rule: boolean;
  readonly zero: boolean;
  readonly callerTool: boolean;
}

export interface StoryParityCase {
  readonly name: string;
  readonly story: StoryParityStory;
  readonly reader: StoryParityReader;
  readonly expected: StoryParityExpectation;
}

const expectationOf = (story: StoryParityStory, reader: StoryParityReader) => {
  const rule = Array.some(story.readers, (person) => person === reader);
  const circleAgentBranch = Array.some(story.circleAgentReaders, (agent) => agent === reader);

  return {
    rule,
    zero: rule && !Array.contains(STORY_PARITY_ZERO_REFUSED_READERS, reader),
    callerTool:
      story.mergedIntoStoryId === null &&
      (isCircleAgentReader(STORY_PARITY_SESSIONS[reader]) ? circleAgentBranch : rule),
  } satisfies StoryParityExpectation;
};

export const STORY_PARITY_CASES: ReadonlyArray<StoryParityCase> = Array.flatMap(
  STORY_PARITY_STORIES,
  (story) =>
    Array.map(STORY_PARITY_READERS, (reader) => ({
      name: `${story.name} read by ${reader}`,
      story,
      reader,
      expected: expectationOf(story, reader),
    })),
);

export const STORY_PARITY_GATES = Array.filterMap(STORY_PARITY_STORIES, ({ row }) =>
  storyAudienceGate(row),
);
