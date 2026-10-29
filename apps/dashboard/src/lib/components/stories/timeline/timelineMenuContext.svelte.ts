import type { TimelineMenuRow } from "./types";
import { getContext, setContext } from "svelte";
import { ListRowMenu } from "$lib/components/circleChat/listRowMenu.svelte";

const TIMELINE_MENU_KEY = Symbol("stories-timeline-menu");

export const timelineMomentKey = (sourceId: string) => `moment:${sourceId}`;

interface ProvideTimelineMenuOptions {
  readonly accepts: (event: MouseEvent) => boolean;
}

export const provideTimelineMenu = ({ accepts }: ProvideTimelineMenuOptions) =>
  setContext(
    TIMELINE_MENU_KEY,
    new ListRowMenu<TimelineMenuRow>({
      rowAttribute: ["data-timeline-moment", "data-timeline-row"],
      blocked: () => false,
      accepts,
    }),
  );

export const useTimelineMenu = () => getContext<ListRowMenu<TimelineMenuRow>>(TIMELINE_MENU_KEY);
