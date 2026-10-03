import type { ZeroMutationErrorReporter } from "@reintersect/zero-svelte";
import type { StoryZeroView } from "$lib/components/agents/storyZero";
import type { PanelTabRow } from "./types.ts";
import { QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
import { setContext } from "svelte";
import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";

export type PanelStoryState = "loading" | "error" | "empty" | "populated";

export const STORY_CONVERSATION_ID = "conversation-story";

const STORY_TITLES = ["Terminal", "Terminal 2", "Tests", "Dev server", "Logs", "Migrations"];

const storyTab = (title: string, index: number): PanelTabRow => ({
  id: `tab-story-${index + 1}`,
  memberId: "member-story",
  conversationId: STORY_CONVERSATION_ID,
  kind: "terminal",
  targetId: null,
  path: null,
  title,
  position: `a${index + 1}`,
  createdAt: 1_758_600_000_000,
  updatedAt: 1_758_600_000_000,
});

export const storyTabs = (count: number): ReadonlyArray<PanelTabRow> =>
  STORY_TITLES.slice(0, count).map(storyTab);

export const STORY_DRAG_IMAGE_TAB = storyTab("Dev server", 3);

export const panelTabsView = (state: PanelStoryState): StoryZeroView => {
  if (state === "loading") return { current: [], details: UNKNOWN };
  if (state === "error") return { current: [], details: ERRORED };
  if (state === "empty") return { current: [], details: COMPLETE };

  return { current: storyTabs(STORY_TITLES.length), details: COMPLETE };
};

export const setupPanelStory = (state: () => PanelStoryState) => {
  setQueryClientContext(new QueryClient());
  setContext<ZeroMutationErrorReporter>(Symbol.for("zero-mutation-reporter"), () => undefined);
  setStoryZero((queryName) =>
    queryName === "panelTabs.forConversation"
      ? panelTabsView(state())
      : { current: undefined, details: UNKNOWN },
  );
};
