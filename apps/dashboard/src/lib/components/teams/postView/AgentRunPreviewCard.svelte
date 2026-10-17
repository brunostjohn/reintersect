<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import ArrowRight from "@lucide/svelte/icons/arrow-right";
  import Clock from "@lucide/svelte/icons/clock";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { cn, useTimestamp } from "@reintersect/ui";
  import removeMarkdown from "remove-markdown";
  import { resolve } from "$app/paths";
  import { formatDuration } from "$lib/components/agents/messages/chainSummary";
  import AgentAvatar from "$lib/components/agents/rows/AgentAvatar.svelte";
  import { formatAgentModelName } from "$lib/components/agents/rows/conversationMeta";
  import AgentRunStatusIcon from "$lib/components/teams/postView/agentRuns/AgentRunStatusIcon.svelte";
  import { getLastTranscriptSummary } from "$lib/components/teams/postView/agentRuns/runPhase";
  import { useAgentRunActivity } from "$lib/components/teams/postView/agentRuns/useAgentRunActivity.svelte";
  import { useAgentNoun } from "$lib/preferences";
  import { useAgentConversationPrefetchIntent } from "$lib/prefetches/useAgentConversationPrefetch.svelte";

  interface Props {
    run: NonNullable<QueryResultType<typeof queries.ai.executionPreview>>;
  }

  const { run }: Props = $props();

  const agentNoun = useAgentNoun();
  const prefetch = useAgentConversationPrefetchIntent(() => ({ id: run.id, origin: run }));
  const activity = useAgentRunActivity(() => run);
  const timestamp = useTimestamp(() => ({ time: new Date(run.createdAt), format: "compact" }));
  const timeLabel = $derived(
    timestamp.time === "now"
      ? m.common_time_just_now()
      : m.circles_event_time_ago({ time: timestamp.time }),
  );
  const title = $derived(
    run.title?.replace(/^Execute: /, "") || m.common_labels_untitled_conversation(),
  );
  const modelName = $derived(formatAgentModelName(run.modelId));
  const excerpt = $derived(removeMarkdown(getLastTranscriptSummary(run)?.lastText ?? "").trim());
  const showsLine = $derived(activity.turnActive || activity.phase === "awaiting");
  const summary = $derived(
    activity.outcome?.sentence ?? (showsLine ? activity.line.text : excerpt || activity.line.text),
  );
  const failed = $derived(activity.phase === "failed" || activity.outcome?.kind === "failed");
  const statusLabel = $derived.by(() => {
    if (failed) return m.common_status_failed();

    switch (activity.phase) {
      case "queued":
        return m.agents_activity_agent_status_starting();
      case "running":
        return m.common_status_running();
      case "awaiting":
        return m.circles_run_needs_input();
      case "settled":
        return m.agents_activity_agent_status_finished();
    }
  });
  const href = $derived(resolve(`/agents/${run.id}`));
</script>

<div class="flex min-w-0 flex-col gap-2.5 px-4 py-3.5" {@attach prefetch.intent}>
  <div class="flex items-center gap-1.5 text-xs text-muted-foreground">
    <AgentAvatar conversationId={run.id} class="size-5 shrink-0" />
    <span class="font-medium">{agentNoun.title}</span>
    <span>{m.circles_execute_action()}</span>
    <time
      datetime={new Date(run.createdAt).toISOString()}
      title={new Date(run.createdAt).toLocaleString()}
      class="ml-auto shrink-0 whitespace-nowrap tabular-nums"
      >{timeLabel}</time
    >
  </div>

  <div class="min-w-0">
    <a
      {href}
      class="line-clamp-2 break-words rounded-sm text-[15px] font-medium leading-snug text-foreground no-underline underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >{title}</a
    >
    <p
      class="mt-1.5 line-clamp-4 break-words text-[13px] leading-relaxed text-muted-foreground"
      role="status"
    >
      {summary}
    </p>
  </div>

  <div class="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-muted-foreground">
    <div class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
      <span
        class={cn(
          "inline-flex shrink-0 items-center gap-1 whitespace-nowrap",
          failed && "text-destructive",
          !failed && (activity.phase === "awaiting" || activity.outcome?.kind === "complete") &&
            "text-brand-600 dark:text-brand-300",
        )}
      >
        {#if activity.turnActive}
          <LoaderCircle
            class="size-3.5 animate-spin motion-reduce:animate-none"
            aria-hidden="true"
          />
        {:else}
          <AgentRunStatusIcon phase={activity.phase} outcome={activity.outcome} />
        {/if}
        {statusLabel}
      </span>
      {#if activity.displayedMs >= 1000}
        <span class="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap tabular-nums">
          <Clock class="size-3.5" aria-hidden="true" />
          {formatDuration(activity.displayedMs)}
        </span>
      {/if}
      {#if modelName}
        <span class="min-w-0 truncate" title={modelName}>{modelName}</span>
      {/if}
    </div>
    <a
      {href}
      class="-my-1 -mr-1.5 ml-auto inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-1 no-underline transition-colors hover:bg-muted/60 hover:text-foreground focus-visible:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
      >{m.mentions_agent_conversation_card_open()}
      <ArrowRight class="size-3" aria-hidden="true" /></a
    >
  </div>
</div>
