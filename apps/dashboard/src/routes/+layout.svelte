<script lang="ts">
  import "@reintersect/tailwind-config/styles.css";
  import "../app.css";
  import type { LayoutProps } from "./$types";
  import { RegistryProvider } from "@reintersect/effect-atom-svelte";
  import { setIsPhoneContext, Toaster, Tooltip } from "@reintersect/ui";
  import { HotkeysProvider } from "@tanstack/svelte-hotkeys";
  // import { RenderScan } from "svelte-render-scan";
  import { QueryClientProvider } from "@tanstack/svelte-query";
  import { ModeWatcher } from "mode-watcher";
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

  setIsPhoneContext();
</script>

<!-- {#if dev}
  <RenderScan />
{/if} -->

<!-- Must precede <Toaster />: ModeWatcher assigns darkClassNames when it is created, and
     Sonner reads mode.current, whose getter performs the class write. Created in the other
     order, the first read runs while the class list is still empty. -->
<ModeWatcher defaultMode="system" disableHeadScriptInjection />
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
