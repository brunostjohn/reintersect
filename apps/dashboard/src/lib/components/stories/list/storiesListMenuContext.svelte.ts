import type { StoryMenuRow } from "./types";
import { getContext, setContext } from "svelte";
import { ListRowMenu } from "$lib/components/circleChat/listRowMenu.svelte";

const STORIES_LIST_MENU_KEY = Symbol("stories-list-menu");

export const provideStoriesListMenu = () =>
  setContext(
    STORIES_LIST_MENU_KEY,
    new ListRowMenu<StoryMenuRow>({ rowAttribute: "data-story-row-body", blocked: () => false }),
  );

export const useStoriesListMenu = () =>
  getContext<ListRowMenu<StoryMenuRow>>(STORIES_LIST_MENU_KEY);
