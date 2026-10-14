<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Sidebar } from "@reintersect/ui";
  import { untrack } from "svelte";
  import SidebarSectionsStorySidebar from "$lib/components/ui/sidebar/sections/SidebarSectionsStorySidebar.svelte";
  import { SIDEBAR_WIDTH_DEFAULT_PX } from "$lib/preferences/sidebarLayout";
  import { useSidebarLayout } from "$lib/preferences/sidebarLayout.svelte";
  import { useSidebarSections } from "$lib/preferences/sidebarSections.svelte";
  import SidebarPaneGroup from "./SidebarPaneGroup.svelte";

  interface Props {
    width?: number;
  }

  const { width = SIDEBAR_WIDTH_DEFAULT_PX }: Props = $props();

  const PLACEHOLDER_ROWS = ["first", "second", "third", "fourth", "fifth", "sixth"];

  const layout = useSidebarLayout();

  untrack(() => {
    const user = `story-sidebar-pane-${width}`;

    layout.bindUser(user);
    useSidebarSections().bindUser(user);
    layout.setOrder([]);
    layout.previewWidth(width);
    layout.commitWidth();
  });
</script>

<Sidebar.Provider class="h-[44rem] min-h-0 overflow-hidden bg-background text-foreground">
  <SidebarPaneGroup>
    {#snippet sidebar()}
      <SidebarSectionsStorySidebar />
    {/snippet}
    <main class="flex h-full min-w-0 flex-col bg-background">
      <div class="flex h-12 shrink-0 items-center gap-2 border-b border-border/70 px-4">
        <span class="truncate text-sm font-semibold">{m.common_labels_circles()}</span>
        <span class="ml-auto font-mono text-xs tabular-nums text-muted-foreground">
          {layout.displayWidth}px
        </span>
      </div>
      <div class="mx-auto flex w-full max-w-3xl flex-col gap-3 p-6">
        {#each PLACEHOLDER_ROWS as row (row)}
          <div class="h-16 rounded-md bg-muted/50"></div>
        {/each}
      </div>
    </main>
  </SidebarPaneGroup>
</Sidebar.Provider>
