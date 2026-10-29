import type { StoryContextLine } from "#ai/types";
import { Array } from "effect";

export const STORY_CONTEXT_HEADING = "## Stories";

export interface StoriesSectionOptions {
  readonly place: string;
  readonly lines: ReadonlyArray<StoryContextLine>;
}

export const storyContextIntro = (place: string) =>
  `The stories ${place} belongs to, most recently active first, each with its phase and where it stands. Call ReadStory with a story's id to read the whole story, and never guess at or quote parts of it you weren't shown.`;

export const storyContextList = (lines: ReadonlyArray<StoryContextLine>) =>
  Array.join(
    Array.map(lines, ({ storyId, url, text }) => `- ${text} (id ${storyId}, ${url})`),
    "\n",
  );

export const storiesSection = ({ place, lines }: StoriesSectionOptions) =>
  Array.match(lines, {
    onEmpty: () => "",
    onNonEmpty: (listed) =>
      [STORY_CONTEXT_HEADING, storyContextIntro(place), storyContextList(listed)].join("\n\n"),
  });
