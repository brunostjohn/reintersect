import { Option, Schema } from "effect";

export const STORY_SCREEN_TABS = ["story", "context"] as const;

export const StoryScreenTabSchema = Schema.Literal(...STORY_SCREEN_TABS);

export type StoryScreenTab = typeof StoryScreenTabSchema.Type;

export const STORY_SCREEN_TAB_PARAM = "tab";

export const STORY_SCREEN_TAB_STORAGE_PREFIX = "reintersect::stories::tab";

export const decodeStoryScreenTab = Schema.decodeUnknownOption(StoryScreenTabSchema);

export const storyScreenTabFrom = (params: URLSearchParams) =>
  decodeStoryScreenTab(params.get(STORY_SCREEN_TAB_PARAM));

export const withStoryScreenTab = (url: URL, tab: StoryScreenTab) => {
  const next = new URL(url);

  if (tab === "context") next.searchParams.set(STORY_SCREEN_TAB_PARAM, tab);
  else next.searchParams.delete(STORY_SCREEN_TAB_PARAM);

  return next;
};

interface StoryScreenTabOptions {
  readonly linked: Option.Option<StoryScreenTab>;
  readonly stored: unknown;
}

export const initialStoryScreenTab = ({ linked, stored }: StoryScreenTabOptions) =>
  Option.getOrElse(
    Option.orElse(linked, () => decodeStoryScreenTab(stored)),
    (): StoryScreenTab => "story",
  );

export const otherStoryScreenTab = (tab: StoryScreenTab): StoryScreenTab =>
  tab === "story" ? "context" : "story";
