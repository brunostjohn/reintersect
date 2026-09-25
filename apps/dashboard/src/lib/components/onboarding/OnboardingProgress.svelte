<script lang="ts">
  import { m } from "@reintersect/copy/messages";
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
    aria-label={m.common_a11y_setup_progress()}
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
    <span class="tabular-nums">{m.onboarding_progress_position({ position, total })}</span>
    {#if upcoming}
      <span class="truncate">{m.onboarding_progress_next({ label: upcoming })}</span>
    {:else}
      <span>{m.onboarding_progress_last_step()}</span>
    {/if}
  </div>
</div>
