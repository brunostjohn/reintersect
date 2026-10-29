import type { StoryEditorAdapter } from "./types.ts";
import { getContext, setContext } from "svelte";

const STORY_EDITOR_ADAPTER_KEY: unique symbol = Symbol.for(
  "@reintersect/tiptap/story-editor-adapter",
);

export const setStoryEditorAdapter = (adapter: StoryEditorAdapter) =>
  setContext(STORY_EDITOR_ADAPTER_KEY, adapter);

export const getStoryEditorAdapter = (contexts: ReadonlyMap<unknown, unknown>) =>
  contexts.get(STORY_EDITOR_ADAPTER_KEY) as StoryEditorAdapter | undefined;

export const useStoryEditorAdapter = () =>
  getContext<StoryEditorAdapter | undefined>(STORY_EDITOR_ADAPTER_KEY);
