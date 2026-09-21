<script lang="ts">
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import SignalHigh from "@lucide/svelte/icons/signal-high";
  import SignalLow from "@lucide/svelte/icons/signal-low";
  import SignalMedium from "@lucide/svelte/icons/signal-medium";

  interface Props {
    priority: number | null;
  }

  const { priority }: Props = $props();

  const icons = new Map([
    [1, CircleAlert],
    [2, SignalHigh],
    [3, SignalMedium],
    [4, SignalLow],
  ]);
  const Icon = $derived(icons.get(priority ?? 0));
</script>

{#if Icon}
  <Icon class="size-3.5 shrink-0" aria-hidden="true" />
{/if}
