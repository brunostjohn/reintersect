import type { StoryCollabState } from "$lib/stories/collab/storyCollabState";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Duration, Match } from "effect";

export const STORY_COLLAB_NOTICE_DELAY = Duration.seconds(5);

export type StoryCollabNotice = "none" | "trying" | "offline" | "outdated";

export const storyCollabNotice = (state: StoryCollabState) =>
  Match.value(state._tag).pipe(
    Match.withReturnType<StoryCollabNotice>(),
    Match.whenOr("Live", "Revoked", "Reloading", "Unavailable", () => "none"),
    Match.when("Outdated", () => "outdated"),
    Match.when("Offline", () => "offline"),
    Match.orElse(() => "trying"),
  );

interface StoryFallbackSource {
  readonly emoji: string | null;
  readonly title: string;
}

export const storyFallbackDoc = ({ emoji, title }: StoryFallbackSource) => ({
  type: "doc",
  content: [
    {
      type: STORY_NODE.title,
      attrs: { emoji },
      content: title.trim().length === 0 ? [] : [{ type: "text", text: title.trim() }],
    },
  ],
});
