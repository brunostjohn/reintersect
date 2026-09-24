<script module lang="ts">
  const LISTED_REPOSITORY_LIMIT = 8;
</script>

<script lang="ts">
  import type { WorkspaceCodingRepository, WorkspaceCodingTotals } from "./workspaceCodingMemory";
  import { Button, buttonVariants, Skeleton } from "@reintersect/ui";
  import { relativeDayLabel } from "$lib/components/agents/parts/relativeDayLabel";
  import { pluralize } from "$lib/components/agents/parts/sentence";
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
    if (showAll) return "Show fewer";

    return remaining === 1 ? "Show 1 more repository" : `Show ${remaining} more repositories`;
  });
  const totalsLine = $derived.by(() => {
    if (totals.contributorCount === 0) {
      return "No one has contributed to this workspace's memory yet.";
    }

    const members = pluralize(totals.contributorCount, "member");
    const verb = totals.contributorCount === 1 ? "has" : "have";

    if (totals.repositoryCount === 0) {
      return `${members} ${verb} contributed. No coding agent has run here yet.`;
    }

    return `${members} ${verb} contributed, across ${pluralize(totals.repositoryCount, "repository", "repositories")}.`;
  });
</script>

<section
  aria-busy={status === "loading"}
  aria-label="Coding agents"
  class="overflow-hidden rounded-xl border border-muted-foreground/20"
  {...testIdProps("workspaceCodingAgents")}
>
  <header class="px-4 py-4 sm:px-5">
    <h3 class="text-sm font-medium">Coding agents</h3>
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
        Couldn't read the workspace counts.
      </p>
      <Button
        variant="ghost"
        size="sm"
        class="-ml-2 mt-2 h-8 px-2 text-[13px] text-muted-foreground"
        onclick={onretry}
      >
        Try again
      </Button>
    </div>
  {:else if repositories.length === 0}
    <div class="border-t border-border/60 px-4 py-4 sm:px-5">
      <p class="text-[13px] text-muted-foreground" role="status">
        Sessions from Claude Code, Cursor and Codex land here once someone installs the plugin and
        signs in.
      </p>
      <a
        class={buttonVariants({ size: "sm", variant: "outline", class: "mt-3 h-8 text-[13px]" })}
        href="/settings/mcp"
      >
        Install the plugin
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
                  {pluralize(row.branchCount, "branch", "branches")}
                </span>
                <span aria-hidden="true">·</span>
              {/if}
              <span class="tabular-nums">
                {pluralize(row.sessionCount, "session")}
              </span>
              <span aria-hidden="true">·</span>
              <span class="tabular-nums">
                {pluralize(row.contributorCount, "person", "people")}
              </span>
              <span class="flex items-center gap-2">
                {#each row.hosts as host (host.host)}
                  {@const HostIcon = clientIconFor(HOST_CLIENTS[host.host])}
                  <span class="flex items-center gap-1" title={HOST_LABELS[host.host]}>
                    <HostIcon class="size-3.5 shrink-0" aria-hidden="true" />
                    <span class="tabular-nums">{host.sessionCount}</span>
                    <span class="sr-only">{HOST_LABELS[host.host]} sessions</span>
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
