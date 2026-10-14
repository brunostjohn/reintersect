import type { SidebarSectionDndOptions } from "./sectionDnd.svelte";
import { getContext, setContext } from "svelte";
import { SidebarSectionDnd } from "./sectionDnd.svelte";

const SIDEBAR_SECTION_DND_KEY = Symbol("sidebar-section-dnd");

export const provideSidebarSectionDnd = (options?: SidebarSectionDndOptions) =>
  setContext(SIDEBAR_SECTION_DND_KEY, new SidebarSectionDnd(options));

export const useSidebarSectionDnd = () =>
  getContext<SidebarSectionDnd | undefined>(SIDEBAR_SECTION_DND_KEY);
