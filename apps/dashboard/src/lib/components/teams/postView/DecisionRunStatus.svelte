<script lang="ts">
  import type { DecisionPost } from "./types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { Button, useTimestamp } from "@reintersect/ui";
  import { testIdProps } from "$lib/utils";

  interface Props {
    post: DecisionPost;
    isPending: boolean;
    isFailed: boolean;
    decisionsEnabled: boolean;
    onRetry: () => void;
  }

  const { post, isPending, isFailed, decisionsEnabled, onRetry }: Props = $props();

  const latestRun = $derived(post.latestDecisionRun);
  const requesterName = $derived(
    [latestRun?.requestedByMember?.user?.firstName, latestRun?.requestedByMember?.user?.lastName]
      .filter(Boolean)
      .join(" ") || "a member",
  );
  const latestRunDate = $derived(new Date(latestRun?.createdAt ?? 0));
  const latestRunTimestamp = useTimestamp(() => ({ time: latestRunDate }));
</script>

{#if isPending && latestRun}
  <div
    {...testIdProps("decisionPending")}
    class="flex flex-col rounded-xl border bg-muted/30 px-5 py-4 sm:px-6"
  >
    <div class="flex items-center gap-2">
      <LoaderCircle class="size-4 animate-spin text-muted-foreground" />
      <p class="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Deciding</p>
    </div>
    <p class="mt-2 text-sm text-muted-foreground">
      Started by <span class="text-foreground">{requesterName}</span>
      <time datetime={latestRunDate.toISOString()} title={latestRunDate.toLocaleString()}
        >{latestRunTimestamp.time}</time
      >. Replies posted after it started may not be reflected in the decision.
    </p>
  </div>
{:else if isFailed && latestRun}
  <div
    {...testIdProps("decisionFailed")}
    class="flex items-center justify-between gap-4 rounded-xl border bg-muted/30 px-5 py-3 sm:px-6"
  >
    <p class="text-sm text-muted-foreground">
      {latestRun.failureReason ?? "We couldn't make a clear decision from this conversation yet."}
    </p>
    {#if decisionsEnabled}
      <Button
        variant="link"
        size="sm"
        class="shrink-0 text-foreground underline underline-offset-4"
        onclick={onRetry}
      >
        Try again
      </Button>
    {/if}
  </div>
{/if}
