<script lang="ts">
  import type { RecapCallNoun, RecapStatus } from "./types";
  import { m } from "@reintersect/copy/messages";
  import Button from "@reintersect/ui/components/Button";
  import Shimmer from "@reintersect/ui/components/Shimmer";
  import Skeleton from "@reintersect/ui/components/Skeleton";

  const LINE_WIDTHS = ["w-11/12", "w-full", "w-4/5", "w-2/3"];

  interface Props {
    status: Exclude<RecapStatus, "ready">;
    noun?: RecapCallNoun;
    deletedBy?: string | null;
    retrying?: boolean;
    onRetry?: () => void;
  }

  const { status, noun = "call", deletedBy = null, retrying = false, onRetry }: Props = $props();
</script>

{#if status === "transcribing" || status === "summarizing"}
  <div class="flex flex-col gap-5" aria-live="polite">
    <Shimmer as="p" phase="global" class="text-sm font-medium text-muted-foreground">
      {status === "transcribing"
        ? m.calls_recap_status_transcribing({ noun })
        : m.calls_recap_writing_summary()}
    </Shimmer>
    <div class="flex flex-col gap-3" aria-hidden="true">
      <Skeleton class="h-6 w-3/5" />
      {#each LINE_WIDTHS as width (width)}
        <Skeleton class="h-3.5 {width}" />
      {/each}
    </div>
  </div>
{:else if status === "failed"}
  <div class="flex flex-col items-start gap-3" role="alert">
    <p class="text-sm">{m.calls_recap_status_failed({ noun })}</p>
    {#if onRetry}
      <Button
        size="sm"
        class="bg-brand-600 text-white hover:bg-brand-700 disabled:bg-brand-600/60 disabled:text-white/80"
        disabled={retrying}
        onclick={onRetry}
      >
        {retrying ? m.calls_recap_status_trying_again() : m.common_actions_try_again()}
      </Button>
    {/if}
  </div>
{:else if status === "deleted"}
  <p class="text-sm text-muted-foreground">
    {deletedBy === null ? m.calls_recap_deleted() : m.calls_recap_deleted_by({ name: deletedBy })}
  </p>
{:else if status === "skipped"}
  <p class="text-sm text-muted-foreground">
    {m.calls_recap_status_skipped({ noun })}
  </p>
{:else}
  <p class="text-sm text-muted-foreground">
    {m.calls_recap_status_open({ noun })}
  </p>
{/if}
