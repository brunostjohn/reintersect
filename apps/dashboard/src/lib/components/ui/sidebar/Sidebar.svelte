<script lang="ts">
  import { Sidebar } from "@reintersect/ui";
  import ActivityViewport from "$lib/components/ui/sidebar/ActivityViewport.svelte";
  import Agents from "$lib/components/ui/sidebar/agents/Agents.svelte";
  import { Favourites } from "$lib/components/ui/sidebar/favourites";
  import OrgPickerHeader from "$lib/components/ui/sidebar/OrgPickerHeader.svelte";
  import People from "$lib/components/ui/sidebar/people/People.svelte";
  import StaticItems from "$lib/components/ui/sidebar/StaticItems.svelte";
  import { SetupChecklist } from "$lib/components/ui/sidebar/setup";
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
  <OrgPickerHeader />
  <ActivityViewport>
    <StaticItems />
    <!-- <Lists /> -->
    <Favourites />
    <Teams />
    {#if agentsFlag.flagValue}
      <Agents />
    {/if}
    <People />
    <!-- <Projects /> -->
  </ActivityViewport>
  <SetupChecklist />
  <!-- <Footer /> -->
  <UserFooter />
</Sidebar.Root>
