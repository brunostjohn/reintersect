<script lang="ts">
  import type { TaskOutcome } from "$lib/components/agents/messages/executeParts";
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import CircleCheckBig from "@lucide/svelte/icons/circle-check-big";
  import { cn } from "@reintersect/ui/utils";
  import { testIdProps } from "$lib/utils";

  interface Props {
    outcome: TaskOutcome;
  }

  const { outcome }: Props = $props();

  const failed = $derived(outcome.kind === "failed");
</script>

<div
  role={failed ? "alert" : "status"}
  data-task-outcome={outcome.kind}
  class={cn(
    "mt-6 mb-2 flex items-start gap-2 rounded-lg border px-3 py-2 text-sm",
    failed ? "border-destructive/30 bg-destructive/5" : "border-border bg-muted/40",
  )}
  {...testIdProps("taskOutcome")}
>
  {#if failed}
    <CircleAlert class="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
  {:else}
    <CircleCheckBig
      class="mt-0.5 size-4 shrink-0 text-brand-600 dark:text-brand-300"
      aria-hidden="true"
    />
  {/if}
  <p class="min-w-0">{outcome.sentence}</p>
</div>
