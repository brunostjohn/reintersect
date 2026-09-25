<script module lang="ts">
  const LISTED_REPOSITORY_LIMIT = 8;
</script>

<script lang="ts">
  import type { WorkspaceCodingRepository, WorkspaceCodingTotals } from "./workspaceCodingMemory";
  import { m } from "@reintersect/copy/messages";
  import { Button, buttonVariants, Skeleton } from "@reintersect/ui";
  import { relativeDayLabel } from "$lib/components/agents/parts/relativeDayLabel";
  import { clientIconFor } from "$lib/components/ui/settings/parts/mcp/clientIcon";
  import {
    HOST_CLIENTS,
    HOST_LABELS,
  } from "$lib/components/ui/settings/parts/memory/codingSessions";
  import GithubIcon from "$lib/components/ui/settings/parts/organisation/integrations/GithubIcon.svelte";
  import { testIdProps } from "$lib/utils";

  interface Props {
    repositories: readonly WorkspaceCodingRepository[];
    totals: WorkspaceCodingTotals;
    status: "loading" | "failed" | "ready";
    onretry: () => void;
  }

  const { repositories, totals, status, onretry }: Props = $props();

  const SKELETON_ROWS = ["w-44", "w-32", "w-40"];

  let showAll = $state(false);

  const listed = $derived(showAll ? repositories : repositories.slice(0, LISTED_REPOSITORY_LIMIT));
  const remaining = $derived(Math.max(repositories.length - LISTED_REPOSITORY_LIMIT, 0));
  const showAllLabel = $derived.by(() => {
    if (showAll) return m.common_actions_show_fewer();

    return m.common_counts_show_more_repositories({ count: remaining });
  });
  const totalsLine = $derived.by(() => {
    if (totals.contributorCount === 0) {
      return m.settings_agents_coding_totals_empty();
    }

    if (totals.repositoryCount === 0) {
      return m.settings_agents_coding_totals_no_runs({ count: totals.contributorCount });
    }

    return m.settings_agents_coding_totals_across({
      count: totals.contributorCount,
      repositories: m.common_counts_repositories({ count: totals.repositoryCount }),
    });
  });
</script>

<section
  aria-busy={status === "loading"}
  aria-label={m.settings_agents_coding_heading()}
  class="overflow-hidden rounded-xl border border-muted-foreground/20"
  {...testIdProps("workspaceCodingAgents")}
>
  <header class="px-4 py-4 sm:px-5">
    <h3 class="text-sm font-medium">{m.settings_agents_coding_heading()}</h3>
    {#if status === "loading"}
      <span class="mt-px block text-[13px]">
        <Skeleton class="inline-block h-3 w-64 max-w-[70vw] align-middle" />
      </span>
    {:else}
      <p class="mt-px text-[13px] text-muted-foreground">{totalsLine}</p>
    {/if}
  </header>

  {#if status === "loading"}
    <div class="divide-y divide-border/60 border-t border-border/60">
      {#each SKELETON_ROWS as row (row)}
        <div class="flex items-start gap-3 px-4 py-2.5 sm:px-5" data-testid="coding-skeleton-row">
          <Skeleton class="mt-0.5 size-7 shrink-0 rounded-md" />
          <span class="min-w-0 flex-1">
            <span class="flex items-baseline gap-2">
              <span class="min-w-0 flex-1 text-[13px] leading-tight">
                <Skeleton class="inline-block h-3 align-middle {row}" />
              </span>
              <span class="shrink-0 text-[11px] leading-tight">
                <Skeleton class="inline-block h-2.5 w-12 align-middle" />
              </span>
            </span>
            <span class="mt-1 block text-[11px] leading-tight">
              <Skeleton class="inline-block h-2.5 w-36 align-middle" />
            </span>
          </span>
        </div>
      {/each}
    </div>
  {:else if status === "failed"}
    <div class="border-t border-border/60 px-4 py-4 sm:px-5">
      <p class="text-[13px] text-muted-foreground" role="status">
        {m.settings_agents_coding_load_failed()}
      </p>
      <Button
        variant="ghost"
        size="sm"
        class="-ml-2 mt-2 h-8 px-2 text-[13px] text-muted-foreground"
        onclick={onretry}
      >
        {m.common_actions_try_again()}
      </Button>
    </div>
  {:else if repositories.length === 0}
    <div class="border-t border-border/60 px-4 py-4 sm:px-5">
      <p class="text-[13px] text-muted-foreground" role="status">
        {m.settings_agents_coding_empty()}
      </p>
      <a
        class={buttonVariants({ size: "sm", variant: "outline", class: "mt-3 h-8 text-[13px]" })}
        href="/settings/mcp"
      >
        {m.common_actions_install_the_plugin()}
      </a>
    </div>
  {:else}
    <ul class="divide-y divide-border/60 border-t border-border/60">
      {#each listed as row (row.repositoryId)}
        <li class="flex items-start gap-3 px-4 py-2.5 sm:px-5">
          <span
            class="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground"
            aria-hidden="true"
          >
            <GithubIcon class="size-4" />
          </span>
          <span class="min-w-0 flex-1">
            <span class="flex items-baseline gap-2">
              <span class="min-w-0 flex-1 truncate text-[13px] font-medium leading-tight">
                {row.fullName}
              </span>
              <span class="shrink-0 text-[11px] leading-tight tabular-nums text-muted-foreground">
                {relativeDayLabel(row.lastActivityAt)}
              </span>
            </span>
            <span
              class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] leading-tight text-muted-foreground"
            >
              {#if row.branchCount > 0}
                <span class="tabular-nums">
                  {m.settings_agents_coding_branch_count({ count: row.branchCount })}
                </span>
                <span aria-hidden="true">·</span>
              {/if}
              <span class="tabular-nums">
                {m.settings_agents_coding_session_count({ count: row.sessionCount })}
              </span>
              <span aria-hidden="true">·</span>
              <span class="tabular-nums">
                {m.settings_agents_coding_person_count({ count: row.contributorCount })}
              </span>
              <span class="flex items-center gap-2">
                {#each row.hosts as host (host.host)}
                  {@const HostIcon = clientIconFor(HOST_CLIENTS[host.host])}
                  <span class="flex items-center gap-1" title={HOST_LABELS[host.host]}>
                    <HostIcon class="size-3.5 shrink-0" aria-hidden="true" />
                    <span class="tabular-nums">{host.sessionCount}</span>
                    <span class="sr-only"
                      >{m.settings_agents_coding_host_sessions({ host: HOST_LABELS[host.host] })}</span
                    >
                  </span>
                {/each}
              </span>
            </span>
          </span>
        </li>
      {/each}
    </ul>

    {#if remaining > 0}
      <div class="px-4 py-1.5 sm:px-5">
        <Button
          variant="ghost"
          size="sm"
          class="ml-8 h-8 px-2 text-[13px] text-muted-foreground"
          onclick={() => (showAll = !showAll)}
        >
          {showAllLabel}
        </Button>
      </div>
    {/if}
  {/if}
</section>
