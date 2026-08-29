<script lang="ts">
  import type { TaskOutcome } from "$lib/components/agents/messages/executeParts";
  import type { RunPhase } from "./types";
  import Check from "@lucide/svelte/icons/check";
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import CircleCheckBig from "@lucide/svelte/icons/circle-check-big";

  interface Props {
    phase: RunPhase;
    outcome?: TaskOutcome;
  }

  const { phase, outcome }: Props = $props();

  const alerting = $derived(phase === "failed" || outcome?.kind === "failed");
</script>

{#if phase === "awaiting"}
  <span
    aria-hidden="true"
    class="size-2 shrink-0 rounded-full bg-brand-600 dark:bg-brand-300"
  ></span>
{:else if alerting}
  <CircleAlert class="size-3.5 shrink-0 text-destructive" aria-hidden="true" />
{:else if outcome?.kind === "complete"}
  <CircleCheckBig class="size-3.5 shrink-0 text-brand-600 dark:text-brand-300" aria-hidden="true" />
{:else if phase === "settled"}
  <Check class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
{/if}
