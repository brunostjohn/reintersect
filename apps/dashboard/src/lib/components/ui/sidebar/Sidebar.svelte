<script lang="ts">
  import { Sidebar } from "@reintersect/ui";
  import { keepCallOnLinkClick } from "$lib/components/calls/stage/pip/callLinks";
  import ActivityViewport from "$lib/components/ui/sidebar/ActivityViewport.svelte";
  import Agents from "$lib/components/ui/sidebar/agents/Agents.svelte";
  import { Favourites } from "$lib/components/ui/sidebar/favourites";
  import OrgPickerHeader from "$lib/components/ui/sidebar/OrgPickerHeader.svelte";
  import { DOCKED_SIDEBAR_CLASS } from "$lib/components/ui/sidebar/pane";
  import People from "$lib/components/ui/sidebar/people/People.svelte";
  import StaticItems from "$lib/components/ui/sidebar/StaticItems.svelte";
  import { SidebarSectionList } from "$lib/components/ui/sidebar/sections";
  import { SetupChecklist } from "$lib/components/ui/sidebar/setup";
  import ExternalCollapsible from "$lib/components/ui/sidebar/teams/ExternalCollapsible.svelte";
  import Teams from "$lib/components/ui/sidebar/teams/Teams.svelte";
  import UserFooter from "$lib/components/ui/sidebar/UserFooter.svelte";
  import { useFeatureFlag } from "$lib/hooks";
  import { SidebarInteraction } from "./sidebarInteraction.svelte";
  import { provideSidebarRankingPaused } from "./sidebarRanking.svelte";

  const sidebar = Sidebar.useSidebar();
  const interaction = new SidebarInteraction();

  provideSidebarRankingPaused(() => interaction.paused || (sidebar.isMobile && sidebar.openMobile));

  const agentsFlag = useFeatureFlag(
    () => "agents",
    () => ({ inDevValue: true, fallbackValue: false }),
  );
</script>

<Sidebar.Root collapsible={sidebar.isMobile ? "offcanvas" : "none"} class={DOCKED_SIDEBAR_CLASS}>
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <!-- biome-ignore lint/a11y/useKeyWithClickEvents: links inside are the keyboard path; this only observes their clicks -->
  <div
    class="flex min-h-0 flex-1 flex-col"
    onclick={keepCallOnLinkClick}
    {@attach interaction.attach}
  >
    <OrgPickerHeader />
    <ActivityViewport>
      <StaticItems />
      <!-- <Lists /> -->
      <SidebarSectionList>
        {#snippet section(key)}
          {#if key === "favourites"}
            <Favourites />
          {:else if key === "circles"}
            <Teams />
          {:else if key === "external"}
            <ExternalCollapsible />
          {:else if key === "agents"}
            {#if agentsFlag.flagValue}
              <Agents />
            {/if}
          {:else if key === "people"}
            <People />
          {/if}
        {/snippet}
      </SidebarSectionList>
      <!-- <Projects /> -->
    </ActivityViewport>
    <SetupChecklist />
    <!-- <Footer /> -->
    <UserFooter />
  </div>
</Sidebar.Root>
