<script lang="ts">
  import { cn } from "@reintersect/ui";
  import { Option } from "effect";
  import { useOnboardingFlow } from "./useOnboardingFlow.svelte";

  const flow = useOnboardingFlow();

  const total = $derived(flow.steps.length);
  const position = $derived(flow.index + 1);
  const upcoming = $derived(
    Option.match(flow.current, {
      onNone: () => undefined,
      onSome: (step) => flow.steps[step.index + 1]?.label,
    }),
  );
</script>

<div class="flex flex-col gap-2">
  <div
    class="flex gap-1"
    role="progressbar"
    aria-label="Setup progress"
    aria-valuemin={1}
    aria-valuemax={total}
    aria-valuenow={position}
  >
    {#each flow.steps as step (step.slug)}
      <div
        class={cn(
          "h-1 flex-1 rounded-full transition-colors duration-200 ease-out motion-reduce:transition-none",
          step.index <= flow.index ? "bg-foreground" : "bg-muted",
        )}
      ></div>
    {/each}
  </div>

  <div class="flex items-baseline justify-between gap-3 text-xs text-muted-foreground">
    <span class="tabular-nums">Step {position} of {total}</span>
    {#if upcoming}
      <span class="truncate">Next: {upcoming}</span>
    {:else}
      <span>Last step</span>
    {/if}
  </div>
</div>
