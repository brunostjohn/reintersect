import { Schema } from "effect";

export const STORY_OPENED_FROM_PARAM = "from";

const STORY_OPENED_FROM_REFERENCE = "reference";

const StoryOpenedFromSchema = Schema.Literal(STORY_OPENED_FROM_REFERENCE);

export const storyReferenceHref = (path: string) =>
  `${path}?${STORY_OPENED_FROM_PARAM}=${STORY_OPENED_FROM_REFERENCE}`;

export const storyOpenedFrom = (searchParams: URLSearchParams) =>
  Schema.decodeUnknownOption(StoryOpenedFromSchema)(searchParams.get(STORY_OPENED_FROM_PARAM));

export const withoutStoryOpenedFrom = (url: URL) => {
  const next = new URL(url);

  next.searchParams.delete(STORY_OPENED_FROM_PARAM);

  return next;
};
