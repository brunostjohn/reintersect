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
  import { afterNavigate, beforeNavigate } from "$app/navigation";
  import { page } from "$app/state";
  import {
    DesktopHandlers,
    DesktopTitlebarDragStrip,
    DesktopUpdater,
    Head,
    UpdatePlease,
  } from "$lib/components";
  import DevToolsLoader from "$lib/devtools/DevToolsLoader.svelte";
  import { setAppUpdateContext } from "$lib/updates";
  import { createQueryClients, posthog } from "$lib";

  const { children }: LayoutProps = $props();

  const appUpdate = setAppUpdateContext();

  afterNavigate(() => posthog.capture("$pageview"));

  beforeNavigate((navigation) => {
    if (!appUpdate.updateReady || navigation.willUnload || !navigation.to?.url) return;
    void appUpdate.applyUpdate("navigation", navigation.to.url.href);
  });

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
          <DevToolsLoader
            trigger
            screen={page.route.id !== null && !page.route.id.startsWith("/(app)")}
          />
        </RegistryProvider>
      </QueryClientProvider>
    </HotkeysProvider>
  </Tooltip.Provider>
</NuqsAdapter>
