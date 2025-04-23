<script lang="ts">
  import { Sidebar } from "@reintersect/ui";
  import StaticItems from "./StaticItems.svelte";
  import Lists from "./Lists.svelte";
  import Teams from "./Teams.svelte";
  import Projects from "./Projects.svelte";
  import Footer from "./Footer.svelte";
  import Header from "./Header.svelte";
  import Favourites from "./Favourites.svelte";
  import People from "./People.svelte";
  import OrgPickerHeader from "./OrgPickerHeader.svelte";
  import UserFooter from "./UserFooter.svelte";
</script>

<Sidebar.Root
  class="h-full"
  sidebarClass={globalThis.RE_IN_DESKTOP_ENV ? "!bg-transparent" : "bg-background"}
  style="-webkit-app-region: drag"
>
  <OrgPickerHeader />
  <Sidebar.Content style="app-region: no-drag;">
    <StaticItems />
    <!-- <Lists /> -->
    <Favourites />
    <Teams />
    <People />
    <!-- <Projects /> -->
  </Sidebar.Content>
  <!-- <Footer /> -->
  <UserFooter />
</Sidebar.Root>
