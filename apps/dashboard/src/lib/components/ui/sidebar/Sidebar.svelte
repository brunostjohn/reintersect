<script lang="ts">
  import { Sidebar } from "@reintersect/ui";
  import { keepCallOnLinkClick } from "$lib/components/calls/stage/pip/callLinks";
  import ActivityViewport from "$lib/components/ui/sidebar/ActivityViewport.svelte";
  import Agents from "$lib/components/ui/sidebar/agents/Agents.svelte";
  import { Favourites } from "$lib/components/ui/sidebar/favourites";
  import OrgPickerHeader from "$lib/components/ui/sidebar/OrgPickerHeader.svelte";
  import People from "$lib/components/ui/sidebar/people/People.svelte";
  import StaticItems from "$lib/components/ui/sidebar/StaticItems.svelte";
  import { SetupChecklist } from "$lib/components/ui/sidebar/setup";
  import ExternalCollapsible from "$lib/components/ui/sidebar/teams/ExternalCollapsible.svelte";
  import Teams from "$lib/components/ui/sidebar/teams/Teams.svelte";
  import UserFooter from "$lib/components/ui/sidebar/UserFooter.svelte";
  import { useFeatureFlag } from "$lib/hooks";

  const agentsFlag = useFeatureFlag(
    () => "agents",
    () => ({ inDevValue: true, fallbackValue: false }),
  );
</script>

<Sidebar.Root
  class="h-full desktop:border-none"
  sidebarClass="bg-background desktop:bg-transparent desktop:lg:pt-8 desktop:not-selectable desktop:!border-none desktop:!border-transparent"
>
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <!-- biome-ignore lint/a11y/useKeyWithClickEvents: links inside are the keyboard path; this only observes their clicks -->
  <div class="contents" onclick={keepCallOnLinkClick}>
    <OrgPickerHeader />
    <ActivityViewport>
      <StaticItems />
      <!-- <Lists /> -->
      <Favourites />
      <Teams />
      <ExternalCollapsible />
      {#if agentsFlag.flagValue}
        <Agents />
      {/if}
      <People />
      <!-- <Projects /> -->
    </ActivityViewport>
    <SetupChecklist />
    <!-- <Footer /> -->
    <UserFooter />
  </div>
</Sidebar.Root>
