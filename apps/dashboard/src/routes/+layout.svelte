<script lang="ts">
  import "@reintersect/tailwind-config/styles.css";
  import type { LayoutProps } from "./$types";
  import { partytownSnippet } from "@qwik.dev/partytown/integration";
  import { RegistryProvider } from "@reintersect/effect-atom-svelte";
  import { Toaster, Tooltip } from "@reintersect/ui";
  // import { RenderScan } from "svelte-render-scan";
  import { QueryClientProvider } from "@tanstack/svelte-query";
  import { NuqsAdapter } from "nuqs-svelte/adapters/svelte-kit";
  import { onMount } from "svelte";
  import { afterNavigate, goto } from "$app/navigation";
  import { page } from "$app/state";
  import { UpdatePlease } from "$lib/components";
  import UrScreenSmallBestie from "$lib/components/UrScreenSmallBestie.svelte";
  import { DevToolsScreen, DevToolsTrigger } from "$lib/devtools";
  import { useIsDesktop } from "$lib/hooks";
  import { dev } from "$lib/utils";
  import { createQueryClients, posthog } from "$lib";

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

  const { queryClient, unload } = createQueryClients();

  onMount(() => {
    setTimeout(() => {
      if (globalThis.RE_IN_DESKTOP_ENV) {
        document.body.classList.add("re-in-desktop-env");
      }
    }, 500);
  });
</script>

<svelte:head>
  <script>
    partytown = {
      forward: ["Intercom", "Featurebase"],
    };
  </script>
  {@html '<script>' + partytownSnippet() + '</script>'}
</svelte:head>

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
        {#if dev && !import.meta.env.VITE_PLAYWRIGHT}
          <DevToolsTrigger />

          {#if !page.route.id?.startsWith("/(app)")}
            <DevToolsScreen />
          {/if}
        <!-- <SvelteQueryDevtools buttonPosition="bottom-right" /> -->
        {/if}
      </RegistryProvider>
    </QueryClientProvider>
  </Tooltip.Provider>
</NuqsAdapter>
