<script lang="ts">
  import type { Snippet } from "svelte";
  import { Sidebar, Tooltip } from "@reintersect/ui";
  import { AppSidebar } from "$lib/components/ui/sidebar";
  import { AppHeader } from "$lib/components/ui";
  import { Composer, composerState } from "$lib/components/composer";

  interface Props {
    children: Snippet;
  }

  const { children }: Props = $props();

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.shiftKey && e.key === "n") {
      e.preventDefault();
      composerState.open = true;
    }
  };
</script>

<svelte:window onkeydown={handleKeyDown} />

<Tooltip.Provider>
  <Sidebar.Provider style="--sidebar-width: 20rem; --sidebar-width-mobile: 20rem;">
    <Composer />
    <AppSidebar />
    <Sidebar.Inset class="">
      <!-- <AppHeader /> -->
      <main class="full relative h-full w-full">
        {@render children()}
      </main>
    </Sidebar.Inset>
  </Sidebar.Provider>
</Tooltip.Provider>
