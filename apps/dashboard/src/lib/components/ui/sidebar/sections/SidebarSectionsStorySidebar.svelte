<script lang="ts">
  import type { SidebarSectionKey } from "$lib/preferences/types";
  import type { SectionDragPreview } from "./sectionSlots.ts";
  import { m } from "@reintersect/copy/messages";
  import { Sidebar } from "@reintersect/ui";
  import { onMount } from "svelte";
  import ActivityViewport from "$lib/components/ui/sidebar/ActivityViewport.svelte";
  import { DOCKED_SIDEBAR_CLASS } from "$lib/components/ui/sidebar/pane";
  import SidebarSection from "$lib/components/ui/sidebar/SidebarSection.svelte";
  import { useAgentNoun } from "$lib/preferences/agentNoun.svelte";
  import SidebarSectionList from "./SidebarSectionList.svelte";

  interface Props {
    hidden?: ReadonlyArray<SidebarSectionKey>;
    loading?: boolean;
    openOnMount?: boolean;
    fold?: boolean;
    preview?: SectionDragPreview;
  }

  interface StoryRow {
    readonly id: string;
    readonly glyph: string;
    readonly name: string;
  }

  const { hidden = [], loading = false, openOnMount = false, fold, preview }: Props = $props();

  const sidebar = Sidebar.useSidebar();
  const agentNoun = useAgentNoun();

  const ROWS: Record<SidebarSectionKey, ReadonlyArray<StoryRow>> = {
    favourites: [
      { id: "fav-product", glyph: "🌱", name: "Product" },
      { id: "fav-ada", glyph: "🙂", name: "Ada Okafor" },
    ],
    circles: [
      { id: "circle-product", glyph: "🌱", name: "Product" },
      { id: "circle-design", glyph: "🎨", name: "Design" },
      { id: "circle-engineering", glyph: "🔧", name: "Engineering" },
      { id: "circle-launch", glyph: "🚀", name: "Launch week and the long tail of follow-ups" },
      { id: "circle-general", glyph: "💬", name: "General" },
    ],
    external: [
      { id: "external-hooli", glyph: "🏢", name: "Hooli" },
      { id: "external-initech", glyph: "🏢", name: "Initech" },
    ],
    agents: [
      { id: "agent-brief", glyph: "✨", name: "Weekly brief" },
      { id: "agent-triage", glyph: "✨", name: "Bug triage" },
    ],
    people: [
      { id: "person-ada", glyph: "🙂", name: "Ada Okafor" },
      { id: "person-lin", glyph: "🙂", name: "Lin Zhao" },
      { id: "person-sam", glyph: "🙂", name: "Sam Reyes" },
    ],
  };

  const labels = $derived({
    favourites: m.sidebar_favourites_heading(),
    circles: m.common_labels_circles(),
    external: m.connect_sidebar_section_external(),
    agents: agentNoun.titlePlural,
    people: m.common_labels_people(),
  });

  onMount(() => {
    if (openOnMount) sidebar.setOpenMobile(true);
  });
</script>

<Sidebar.Root collapsible={sidebar.isMobile ? "offcanvas" : "none"} class={DOCKED_SIDEBAR_CLASS}>
  <ActivityViewport>
    <SidebarSectionList {fold} {preview}>
      {#snippet section(key)}
        {#if !hidden.includes(key)}
          <SidebarSection sectionKey={key} label={labels[key]} {loading}>
            <Sidebar.Menu>
              {#each ROWS[key] as row (row.id)}
                <Sidebar.MenuItem>
                  <Sidebar.MenuButton>
                    <span class="w-4 shrink-0 text-center text-sm" aria-hidden="true"
                      >{row.glyph}</span
                    >
                    <span class="truncate">{row.name}</span>
                  </Sidebar.MenuButton>
                </Sidebar.MenuItem>
              {/each}
            </Sidebar.Menu>
          </SidebarSection>
        {/if}
      {/snippet}
    </SidebarSectionList>
  </ActivityViewport>
</Sidebar.Root>
