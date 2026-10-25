<script lang="ts">
  import type { RecapProcessingStatus } from "$lib/recapEvents";
  import Check from "@lucide/svelte/icons/check";
  import { m } from "@reintersect/copy/messages";
  import Shimmer from "@reintersect/ui/components/Shimmer";

  const STATUS_STEP = {
    pending: 0,
    transcribing: 0,
    summarizing: 1,
    ready: 2,
    failed: -1,
    skipped: -1,
  } satisfies Record<RecapProcessingStatus, number>;

  interface Props {
    status: RecapProcessingStatus | null;
  }

  const { status }: Props = $props();

  const current = $derived(status === null ? -1 : STATUS_STEP[status]);

  const stepPhase = (index: number) => {
    if (index < current) return "done";
    if (index === current) return "active";

    return "idle";
  };

  const steps = $derived(
    [
      {
        key: "transcript",
        label: m.calls_recap_transcript_label(),
        working: m.calls_recap_status_transcribing({ noun: "meeting" }),
      },
      {
        key: "summary",
        label: m.calls_recap_summary_label(),
        working: m.calls_recap_writing_summary(),
      },
    ].map((step, index) => ({ ...step, phase: stepPhase(index) })),
  );
</script>

<div class="flex flex-col gap-3" aria-live="polite">
  <ol class="flex flex-col gap-2">
    {#each steps as step (step.key)}
      <li class="flex items-start gap-3 text-sm leading-5">
        <span class="flex h-[1lh] w-3.5 shrink-0 items-center justify-center" aria-hidden="true">
          {#if step.phase === "done"}
            <Check class="size-3.5 text-muted-foreground" />
          {:else if step.phase === "active"}
            <span class="step-dot size-2 rounded-full bg-brand-600 dark:bg-brand-300"></span>
          {:else}
            <span class="size-2 rounded-full border border-muted-foreground/40"></span>
          {/if}
        </span>
        {#if step.phase === "active"}
          <Shimmer as="span" phase="global" class="font-medium text-foreground">
            {step.working}
          </Shimmer>
        {:else}
          <span class="text-muted-foreground">{step.label}</span>
        {/if}
      </li>
    {/each}
  </ol>
  {#if status === "ready"}
    <Shimmer as="p" phase="global" class="text-sm font-medium text-foreground">
      {m.calls_recap_share_opening()}
    </Shimmer>
  {/if}
</div>

<style>
  .step-dot {
    animation: step-dot-in 320ms cubic-bezier(0.33, 1, 0.68, 1) backwards;
  }

  @keyframes step-dot-in {
    from {
      opacity: 0;
      transform: scale(0.4);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .step-dot {
      animation: none;
    }
  }
</style>
