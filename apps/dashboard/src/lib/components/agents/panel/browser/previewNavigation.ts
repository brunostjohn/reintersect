import type { PreviewOpener } from "./types.ts";
import { getContext, setContext } from "svelte";

const PREVIEW_NAVIGATOR_KEY = Symbol("agent-preview-navigator");

export const providePreviewNavigator = (navigator: PreviewOpener) =>
  setContext(PREVIEW_NAVIGATOR_KEY, navigator);

export const usePreviewNavigator = () =>
  getContext<PreviewOpener | undefined>(PREVIEW_NAVIGATOR_KEY);
