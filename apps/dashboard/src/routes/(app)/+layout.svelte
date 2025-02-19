<script lang="ts">
  import type { Snippet } from "svelte";
  import { Sidebar, Tooltip } from "@reintersect/ui";
  import { AppSidebar } from "$lib/components/ui/sidebar";
  import { AppHeader } from "$lib/components/ui";

  interface Props {
    children: Snippet;
  }

  const { children }: Props = $props();
</script>

<Tooltip.Provider>
  <Sidebar.Provider style="--sidebar-width: 20rem; --sidebar-width-mobile: 20rem;">
    <AppSidebar />
    <Sidebar.Inset class="dark:bg-[#1e1e1e]">
      <AppHeader />
      <main class="relative -top-14 h-full w-full dark:bg-[#1e1e1e]">
        {@render children()}
      </main>
    </Sidebar.Inset>
  </Sidebar.Provider>
</Tooltip.Provider>
