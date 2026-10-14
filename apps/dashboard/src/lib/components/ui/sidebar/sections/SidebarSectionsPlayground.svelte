<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { SidebarSectionKey } from "$lib/preferences/types";
  import type { SectionDragPreview } from "./sectionSlots.ts";
  import { IsTabletOrBelow, Sidebar } from "@reintersect/ui";
  import { untrack } from "svelte";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { useSidebarLayout } from "$lib/preferences/sidebarLayout.svelte";
  import { useSidebarSections } from "$lib/preferences/sidebarSections.svelte";
  import { SIDEBAR_SECTION_KEYS } from "$lib/preferences/types";
  import SidebarSectionsStorySidebar from "./SidebarSectionsStorySidebar.svelte";

  interface Props {
    story: string;
    theme?: StoryTheme;
    order?: ReadonlyArray<SidebarSectionKey>;
    collapsed?: ReadonlyArray<SidebarSectionKey>;
    hidden?: ReadonlyArray<SidebarSectionKey>;
    loading?: boolean;
    fold?: boolean;
    preview?: SectionDragPreview;
  }

  const {
    story,
    theme,
    order = [],
    collapsed = [],
    hidden = [],
    loading = false,
    fold = true,
    preview,
  }: Props = $props();

  const layout = useSidebarLayout();
  const sections = useSidebarSections();
  const isTabletOrBelow = new IsTabletOrBelow();

  untrack(() => {
    const user = `story-sidebar-sections-${story}`;

    layout.bindUser(user);
    sections.bindUser(user);
    layout.setOrder(order);
    for (const key of SIDEBAR_SECTION_KEYS) {
      sections.setCollapsed(key, collapsed.includes(key));
    }
  });
</script>

<PrimitiveStoryFrame {theme} width="narrow" class="w-72 p-0">
  <Sidebar.Provider class="min-h-0 flex-col bg-background text-foreground">
    {#if isTabletOrBelow.current}
      <div class="flex h-14 w-full items-center border-b px-3">
        <Sidebar.Trigger class="size-10 rounded-full" />
      </div>
      <SidebarSectionsStorySidebar {hidden} {loading} {fold} {preview} openOnMount />
    {:else}
      <div class="flex h-[44rem] w-full flex-col">
        <SidebarSectionsStorySidebar {hidden} {loading} {fold} {preview} />
      </div>
    {/if}
  </Sidebar.Provider>
</PrimitiveStoryFrame>
