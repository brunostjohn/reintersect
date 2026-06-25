<script lang="ts">
  import "@reintersect/tailwind-config/styles.css";
  import type { LayoutProps } from "./$types";
  import { RegistryProvider } from "@reintersect/effect-atom-svelte";
  import { Toaster, Tooltip } from "@reintersect/ui";
  import { HotkeysProvider } from "@tanstack/svelte-hotkeys";
  // import { RenderScan } from "svelte-render-scan";
  import { QueryClientProvider } from "@tanstack/svelte-query";
  import { NuqsAdapter } from "nuqs-svelte/adapters/svelte-kit";
  import { afterNavigate } from "$app/navigation";
  import { page } from "$app/state";
  import {
    DesktopHandlers,
    DesktopTitlebarDragStrip,
    DesktopUpdater,
    Head,
    UpdatePlease,
  } from "$lib/components";
  import { DevToolsScreen, DevToolsTrigger } from "$lib/devtools";
  import { dev } from "$lib/utils";
  import { createQueryClients, posthog } from "$lib";

  const { children }: LayoutProps = $props();

  afterNavigate(() => posthog.capture("$pageview"));

  const { queryClient, unload } = createQueryClients();
</script>

<!-- {#if dev}
  <RenderScan />
{/if} -->

<!-- <ModeWatcher /> -->
<Head />
<Toaster />
<UpdatePlease />
<DesktopUpdater />
<DesktopHandlers {unload} />

<DesktopTitlebarDragStrip />

<NuqsAdapter>
  <Tooltip.Provider delayDuration={700}>
    <HotkeysProvider>
      <QueryClientProvider client={queryClient}>
        <RegistryProvider>
          {@render children()}
          {#if dev && !import.meta.env.VITE_PLAYWRIGHT}
            <DevToolsTrigger />

            {#if !page.route.id?.startsWith("/(app)")}
              <DevToolsScreen />
            {/if}
          <!-- <SvelteQueryDevtools buttonPosition="bottom-right" /> -->
          {/if}
        </RegistryProvider>
      </QueryClientProvider>
    </HotkeysProvider>
  </Tooltip.Provider>
</NuqsAdapter>
