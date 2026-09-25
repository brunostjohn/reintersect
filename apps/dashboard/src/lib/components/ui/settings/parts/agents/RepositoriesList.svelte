<script lang="ts">
  import Lock from "@lucide/svelte/icons/lock";
  import { m } from "@reintersect/copy/messages";
  import { Button, Skeleton } from "@reintersect/ui";
  import { orderByName } from "$lib/components/ui/settings/parts/circle/connectorRows";
  import GithubIcon from "$lib/components/ui/settings/parts/organisation/integrations/GithubIcon.svelte";
  import { navigateWithinSettings } from "$lib/components/ui/settings/settingsNavigation";

  interface RepositoryRow {
    repositoryId: string;
    fullName: string;
    private: boolean;
    linked: "everyone" | { circles: readonly string[] } | "none";
  }

  interface Props {
    rows: readonly RepositoryRow[];
    status: "loading" | "failed" | "ready";
    onretry: () => void;
  }

  const LISTED_REPOSITORY_LIMIT = 8;
  const SKELETON_ROWS = 4;
  const INTEGRATIONS_HREF = "/settings/workspace/integrations";

  const { rows, status, onretry }: Props = $props();

  let showAll = $state(false);
  const ordered = $derived(orderByName(rows, (row) => [row.fullName]));
  const listed = $derived(showAll ? ordered : ordered.slice(0, LISTED_REPOSITORY_LIMIT));
  const remaining = $derived(Math.max(rows.length - LISTED_REPOSITORY_LIMIT, 0));
  const linkedCount = $derived(rows.filter((row) => row.linked !== "none").length);
  const countLabel = $derived(
    linkedCount === 0
      ? m.common_labels_none_linked()
      : m.settings_agents_repositories_linked_count({ linked: linkedCount, total: rows.length }),
  );
  const showAllLabel = $derived.by(() => {
    if (showAll) return m.common_actions_show_fewer();

    return m.common_counts_show_more_repositories({ count: remaining });
  });

  const linkLabel = (linked: RepositoryRow["linked"]) => {
    if (linked === "everyone") return m.common_labels_linked_for_everyone();
    if (linked === "none") return m.common_labels_not_linked();

    return m.settings_agents_repositories_linked_in({ circles: linked.circles.join(", ") });
  };
</script>

<section class="overflow-hidden rounded-xl border border-muted-foreground/20">
  <header class="flex items-start justify-between gap-3 px-4 py-4 sm:px-5">
    <div class="min-w-0">
      <h2 class="text-sm font-medium">{m.common_labels_repositories()}</h2>
      <p class="mt-px text-[13px] text-muted-foreground">
        {m.settings_agents_repositories_description()}
      </p>
    </div>
    {#if status === "ready" && rows.length > 0}
      <p class="mt-px shrink-0 text-xs leading-tight tabular-nums text-muted-foreground">
        {countLabel}
      </p>
    {/if}
  </header>

  {#if status === "loading"}
    <ul class="divide-y divide-border/60 border-t border-border/60">
      {#each Array.from({ length: SKELETON_ROWS }, (_, index) => index) as row (row)}
        <li class="flex min-h-11 items-center gap-3 px-4 py-2 sm:px-5">
          <Skeleton class="size-7 shrink-0 rounded-md" />
          <div class="flex min-w-0 flex-1 flex-col gap-0.5">
            <Skeleton class="h-4 w-40" />
            <Skeleton class="h-3 w-24" />
          </div>
          <Skeleton class="h-6 w-16 shrink-0 rounded-md" />
        </li>
      {/each}
    </ul>
  {:else if status === "failed"}
    <div class="border-t border-border/60 px-4 py-4 sm:px-5">
      <p class="text-[13px] text-muted-foreground" role="status">
        {m.settings_agents_repositories_load_failed()}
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
  {:else if rows.length === 0}
    <div class="border-t border-border/60 px-4 py-4 sm:px-5">
      <p class="text-[13px] text-muted-foreground" role="status">
        {m.settings_agents_repositories_empty()}
      </p>
    </div>
  {:else}
    <ul class="divide-y divide-border/60 border-t border-border/60">
      {#each listed as row (row.repositoryId)}
        <li
          class="flex min-h-11 items-center gap-3 px-4 py-2 transition-colors hover:bg-muted/40 sm:px-5"
        >
          <span
            class="flex size-7 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground"
            aria-hidden="true"
          >
            <GithubIcon class="size-4" />
          </span>
          <span class="min-w-0 flex-1">
            <span class="flex min-w-0 items-center gap-1.5">
              <span class="truncate text-[13px] font-medium leading-tight">{row.fullName}</span>
              {#if row.private}
                <Lock class="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span class="sr-only">{m.common_labels_private_repository()}</span>
              {/if}
            </span>
            <span class="mt-0.5 block truncate text-[11px] leading-tight text-muted-foreground">
              {linkLabel(row.linked)}
            </span>
          </span>
          <a
            href={INTEGRATIONS_HREF}
            onclick={(event) => navigateWithinSettings(event, INTEGRATIONS_HREF)}
            aria-label={m.settings_agents_repositories_manage_label({ repository: row.fullName })}
            class="shrink-0 rounded-md px-2 py-1 text-[13px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {m.settings_agents_repositories_manage()}
          </a>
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
