<script lang="ts">
  import { Sidebar } from "@reintersect/ui";
  import StaticItems from "./StaticItems.svelte";
  import Teams from "./Teams.svelte";
  // import Favourites from "./Favourites.svelte";
  import People from "./People.svelte";
  import OrgPickerHeader from "./OrgPickerHeader.svelte";
  import UserFooter from "./UserFooter.svelte";
</script>

<Sidebar.Root
  class="h-full desktop:border-none"
  sidebarClass="bg-background desktop:bg-transparent desktop:pt-6 desktop:drag desktop:!border-none desktop:!border-transparent"
>
  <OrgPickerHeader />
  <Sidebar.Content class="desktop:no-drag">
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
