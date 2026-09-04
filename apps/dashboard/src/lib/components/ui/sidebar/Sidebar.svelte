<script lang="ts">
  import { Sidebar } from "@reintersect/ui";
  import Agents from "$lib/components/ui/sidebar/agents/Agents.svelte";
  import { Favourites } from "$lib/components/ui/sidebar/favourites";
  import OrgPickerHeader from "$lib/components/ui/sidebar/OrgPickerHeader.svelte";
  import { overflowFade } from "$lib/components/ui/sidebar/overflowFade";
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
  <Sidebar.Content class="overflow-fade" {@attach overflowFade}>
    <StaticItems />
    <!-- <Lists /> -->
    <Favourites />
    <Teams />
    {#if agentsFlag.flagValue}
      <Agents />
    {/if}
    <People />
    <!-- <Projects /> -->
  </Sidebar.Content>
  <SetupChecklist />
  <!-- <Footer /> -->
  <UserFooter />
</Sidebar.Root>

<style>
  @property --overflow-fade-top {
    syntax: "<length>";
    inherits: false;
    initial-value: 0px;
  }

  @property --overflow-fade-bottom {
    syntax: "<length>";
    inherits: false;
    initial-value: 0px;
  }

  :global(.overflow-fade) {
    mask-image:
      linear-gradient(to bottom, transparent, black var(--overflow-fade-top)),
      linear-gradient(to top, transparent, black var(--overflow-fade-bottom));
    mask-composite: intersect;
    -webkit-mask-composite: source-in;
    transition:
      --overflow-fade-top 240ms cubic-bezier(0.33, 1, 0.68, 1),
      --overflow-fade-bottom 240ms cubic-bezier(0.33, 1, 0.68, 1);
  }
</style>
