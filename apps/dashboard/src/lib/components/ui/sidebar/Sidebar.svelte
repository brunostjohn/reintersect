<script lang="ts">
  import { Sidebar } from "@reintersect/ui";
  import OrgPickerHeader from "$lib/components/ui/sidebar/OrgPickerHeader.svelte";
  import People from "$lib/components/ui/sidebar/people/People.svelte";
  import StaticItems from "$lib/components/ui/sidebar/StaticItems.svelte";
  import Teams from "$lib/components/ui/sidebar/teams/Teams.svelte";
  import UserFooter from "$lib/components/ui/sidebar/UserFooter.svelte";
</script>

<Sidebar.Root
  class="h-full desktop:border-none"
  sidebarClass="bg-background desktop:bg-transparent desktop:lg:pt-8 desktop:drag desktop:not-selectable desktop:!border-none desktop:!border-transparent"
>
  <OrgPickerHeader />
  <Sidebar.Content class="desktop:drag">
    <StaticItems />
    <!-- <Lists /> -->
    <!-- <Favourites /> -->
    <Teams />
    <People />
    <!-- <Projects /> -->
  </Sidebar.Content>
  <!-- <Footer /> -->
  <UserFooter />
</Sidebar.Root>
