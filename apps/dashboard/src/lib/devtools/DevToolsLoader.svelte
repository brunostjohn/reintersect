<script lang="ts">
  import type { Component } from "svelte";
  import { onMount } from "svelte";

  interface Props {
    screen?: boolean;
    trigger?: boolean;
  }

  const { screen = false, trigger = false }: Props = $props();

  let DevToolsScreen = $state<Component>();
  let DevToolsTrigger = $state<Component>();

  onMount(() => {
    // biome-ignore lint/suspicious/noUndeclaredEnvVars: DEV is a Vite built-in
    if (!(import.meta.env.DEV && !import.meta.env.VITE_PLAYWRIGHT)) return;

    void import("$lib/devtools").then((devTools) => {
      devTools.registerAgentDevtools();

      const { DevToolsScreen: Screen, DevToolsTrigger: Trigger } = devTools;
      DevToolsScreen = Screen;
      DevToolsTrigger = Trigger;
    });
  });
</script>

{#if trigger && DevToolsTrigger}
  <DevToolsTrigger />
{/if}

{#if screen && DevToolsScreen}
  <DevToolsScreen />
{/if}
