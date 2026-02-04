<script lang="ts">
  import "@reintersect/tailwind-config/styles.css";
  // import { RenderScan } from "svelte-render-scan";
  import { QueryClientProvider } from "@tanstack/svelte-query";
  import { Toaster, Tooltip } from "@reintersect/ui";
  import { NuqsAdapter } from "nuqs-svelte/adapters/svelte-kit";
  import { SvelteQueryDevtools } from "@tanstack/svelte-query-devtools";
  import { onMount } from "svelte";
  import { posthog, createQueryClients } from "$lib";
  import { afterNavigate, goto } from "$app/navigation";
  import { useIsDesktop } from "$lib/hooks";
  import { dev } from "$lib/utils";
  import type { LayoutProps } from "./$types";
  import { UpdatePlease } from "$lib/components";
  import UrScreenSmallBestie from "$lib/components/UrScreenSmallBestie.svelte";
  import { RegistryProvider } from "@reintersect/effect-atom-svelte";

  const { children }: LayoutProps = $props();

  afterNavigate(() => posthog.capture("$pageview"));

  const isDesktop = useIsDesktop();
  $effect(() => {
    if (!isDesktop.current) return;

    const unlisten = window.reiDesktop.onRequestNavigate((url) => {
      // eslint-disable-next-line svelte/no-navigation-without-resolve
      goto(url);
    });

    return () => {
      unlisten();
    };
  });

  const { queryClient, unload, edenClient } = createQueryClients();

  onMount(() => {
    setTimeout(() => {
      if (globalThis.RE_IN_DESKTOP_ENV) {
        document.body.classList.add("re-in-desktop-env");
      }
    }, 500);
  });
</script>

<!-- {#if dev}
  <RenderScan />
{/if} -->

<svelte:window onbeforeunload={unload} />
<!-- <ModeWatcher /> -->
<Toaster />
<UpdatePlease />
<NuqsAdapter>
  <Tooltip.Provider delayDuration={700}>
    <QueryClientProvider client={queryClient}>
      <RegistryProvider>
        <UrScreenSmallBestie />
        {@render children()}
        {#if dev}
          <SvelteQueryDevtools buttonPosition="bottom-right" />
        {/if}
      </RegistryProvider>
    </QueryClientProvider>
  </Tooltip.Provider>
</NuqsAdapter>
