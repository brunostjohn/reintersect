<script lang="ts">
  import { Sidebar } from "@reintersect/ui";
  import StaticItems from "./StaticItems.svelte";
  import Lists from "./Lists.svelte";
  import Teams from "./Teams.svelte";
  import Projects from "./Projects.svelte";
  import Footer from "./Footer.svelte";
  import Header from "./Header.svelte";
</script>

<Sidebar.Root
  class="h-full"
  sidebarClass={globalThis.RE_IN_DESKTOP_ENV ? "!bg-transparent" : ""}
  style="-webkit-app-region: drag"
>
  <Header />
  <Sidebar.Content style="app-region: no-drag;">
    <!-- <StaticItems /> -->
    <!-- <Lists /> -->
    <Teams />
    <!-- <Projects /> -->
  </Sidebar.Content>
  <Footer />
</Sidebar.Root>
