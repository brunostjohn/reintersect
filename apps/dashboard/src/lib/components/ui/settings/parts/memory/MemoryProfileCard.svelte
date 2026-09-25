<script lang="ts">
  import type { AgentMemoryScope } from "$lib/analytics";
  import { m } from "@reintersect/copy/messages";
  import { Button, Skeleton, useTimestamp } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { untrack } from "svelte";
  import { analytics } from "$lib/analytics";
  import { useZeroQuery } from "$lib/components/zero";
  import { useAgentNoun } from "$lib/preferences";
  import { testIdProps } from "$lib/utils";
  import MemoryProfileSummary from "./MemoryProfileSummary.svelte";

  interface Props {
    memoryScope: AgentMemoryScope;
    teamId?: string;
    heading: string;
    blurb: string;
  }

  const { memoryScope, teamId, heading, blurb }: Props = $props();

  const agentNoun = useAgentNoun();
  const capturedViews = new Set<string>();

  const awaitingCircle = $derived(memoryScope === "circle" && teamId === undefined);

  const profileQuery = useZeroQuery(() => {
    if (memoryScope === "circle") {
      return teamId === undefined
        ? undefined
        : queries.memories.profile({ scopeKind: "circle", teamId });
    }

    return queries.memories.profile({
      scopeKind: memoryScope === "personal" ? "member" : "workspace",
    });
  });

  const profile = $derived(profileQuery.current);
  const summary = $derived(profile?.summary ?? "");
  const hasProfile = $derived(summary.length > 0);
  const refreshedAt = $derived(profile?.summarizedAt ?? null);
  const refreshedDate = $derived(new Date(refreshedAt ?? Date.now()));
  const refreshed = useTimestamp(() => ({ time: refreshedDate }));

  const summaryKind = $derived(
    profile?.summaryKind === "model" || profile?.summaryKind === "fallback"
      ? profile.summaryKind
      : undefined,
  );

  $effect(() => {
    if (awaitingCircle || profileQuery.loading) return;

    const key = `${memoryScope}:${teamId ?? ""}`;
    if (capturedViews.has(key)) return;

    capturedViews.add(key);
    analytics.capture("agent_memory_page_viewed", {
      scope: memoryScope,
      target_circle_id: teamId,
      has_profile: untrack(() => hasProfile),
      summary_kind: untrack(() => summaryKind),
    });
  });
</script>

<section aria-label={heading}>
  <header class="pb-4">
    <h2 class="text-sm font-medium">{heading}</h2>
    <p class="text-muted-foreground mt-1 text-[13px]">{blurb}</p>
  </header>

  <div
    class="border-muted-foreground/20 overflow-hidden rounded-xl border px-4 py-4 sm:px-5"
    {...testIdProps("agentMemoryProfile")}
  >
    {#if profileQuery.error && !hasProfile}
      <div class="flex min-h-32 flex-col items-center justify-center px-2 text-center">
        <h3 class="text-sm font-medium">{m.settings_agents_memory_load_failed()}</h3>
        <p class="text-muted-foreground mt-1 text-[13px]">
          {m.common_feedback_check_connection_then_try_again()}
        </p>
        <Button class="mt-4" size="sm" variant="outline" onclick={() => profileQuery.refetch()}>
          {m.common_actions_try_again()}
        </Button>
      </div>
    {:else if (awaitingCircle || profileQuery.loading) && !hasProfile}
      <div class="min-h-32" role="status" aria-label={m.settings_agents_memory_loading()}>
        <div class="space-y-2.5">
          <Skeleton class="h-4 w-full" />
          <Skeleton class="h-4 w-11/12" />
          <Skeleton class="h-4 w-2/3" />
        </div>
        <Skeleton class="mt-5 h-3 w-28" />
      </div>
    {:else if !hasProfile}
      <div class="flex min-h-32 flex-col items-center justify-center px-2 text-center">
        <h3 class="text-sm font-medium">{m.settings_agents_memory_empty_title()}</h3>
        <p class="text-muted-foreground mt-1 max-w-sm text-[13px]">
          {m.settings_agents_memory_empty_description({ nounPlural: agentNoun.lowerPlural })}
        </p>
      </div>
    {:else}
      <MemoryProfileSummary {summary} {summaryKind} />

      {#if refreshedAt !== null}
        <time
          class="text-muted-foreground mt-5 block text-xs"
          datetime={refreshedDate.toISOString()}
          title={refreshedDate.toLocaleString()}
          >{m.common_status_updated_at({ time: refreshed.time })}</time
        >
      {/if}
    {/if}
  </div>
</section>
