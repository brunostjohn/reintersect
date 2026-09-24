<script lang="ts">
  import { queries } from "@reintersect/zero";
  import { createQuery } from "@tanstack/svelte-query";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { useZeroQuery } from "$lib/components/zero";
  import WorkspaceCodingAgents from "./WorkspaceCodingAgents.svelte";
  import WorkspaceMemorySummary from "./WorkspaceMemorySummary.svelte";
  import { workspaceCodingMemoryQueryOptions } from "./workspaceCodingMemory";

  const EMPTY_TOTALS = { contributorCount: 0, repositoryCount: 0, sessionCount: 0 };

  const auth = useAuthContext();
  const profileQuery = useZeroQuery(() => queries.memories.profile({ scopeKind: "workspace" }));
  const codingQuery = createQuery(() => workspaceCodingMemoryQueryOptions(auth.orgId));

  const profile = $derived(profileQuery.current);
  const summaryKind = $derived(
    profile?.summaryKind === "model" || profile?.summaryKind === "fallback"
      ? profile.summaryKind
      : undefined,
  );
  const summaryStatus = $derived.by(() => {
    if (profileQuery.error) return "failed" as const;
    if (profileQuery.loading) return "loading" as const;

    return "ready" as const;
  });

  const coding = $derived(codingQuery.data);
  const codingStatus = $derived.by(() => {
    if (codingQuery.isError) return "failed" as const;
    if (coding === undefined) return "loading" as const;

    return "ready" as const;
  });
</script>

<div class="space-y-4">
  <WorkspaceMemorySummary
    summary={profile?.summary ?? ""}
    {summaryKind}
    updatedAt={profile?.summarizedAt ?? null}
    status={summaryStatus}
    onretry={() => profileQuery.refetch()}
  />

  {#if coding?.enabled !== false}
    <WorkspaceCodingAgents
      repositories={coding?.repositories ?? []}
      totals={coding?.totals ?? EMPTY_TOTALS}
      status={codingStatus}
      onretry={() => void codingQuery.refetch()}
    />
  {/if}
</div>
