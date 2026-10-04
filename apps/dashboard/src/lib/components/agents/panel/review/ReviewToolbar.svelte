<script lang="ts">
  import type { CodingReviewReady } from "@reintersect/effect/codingReview";
  import type { ReviewSelection, ReviewTotals } from "./types.ts";
  import ArrowRight from "@lucide/svelte/icons/arrow-right";
  import ListTree from "@lucide/svelte/icons/list-tree";
  import RefreshCw from "@lucide/svelte/icons/refresh-cw";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, Tooltip } from "@reintersect/ui";
  import ReviewLineCounts from "./ReviewLineCounts.svelte";
  import ReviewScopeMenu from "./ReviewScopeMenu.svelte";

  interface Props {
    selection: ReviewSelection;
    data: CodingReviewReady | undefined;
    totals: ReviewTotals | undefined;
    refreshing: boolean;
    treeOpen: boolean;
    onSelect: (selection: ReviewSelection) => void;
    onRefresh: () => void;
    onToggleTree: () => void;
  }

  const {
    selection,
    data,
    totals,
    refreshing,
    treeOpen,
    onSelect,
    onRefresh,
    onToggleTree,
  }: Props = $props();

  const commit = $derived(
    data?.scope === "commit" ? data.commits.find(({ sha }) => sha === data.commit) : undefined,
  );
  const repository = $derived(
    data && data.repositories.length > 1
      ? data.repositories.find(({ repositoryId }) => repositoryId === data.repositoryId)
      : undefined,
  );
</script>

{#snippet iconButton(label: string, onclick: () => void, pressed: boolean | undefined, icon: typeof RefreshCw, spin: boolean)}
  {@const Icon = icon}
  <Tooltip.Root delayDuration={700}>
    <Tooltip.Trigger>
      {#snippet child({ props })}
        <Button
          {...props}
          variant="ghost"
          size="icon"
          aria-label={label}
          aria-pressed={pressed}
          class={cn(
            "size-8 shrink-0 text-muted-foreground hover:bg-muted/50 hover:text-foreground",
            pressed && "bg-muted/60 text-foreground",
          )}
          {onclick}
        >
          <Icon class={cn("size-4", spin && "animate-spin motion-reduce:animate-none")} />
        </Button>
      {/snippet}
    </Tooltip.Trigger>
    <Tooltip.Content>{label}</Tooltip.Content>
  </Tooltip.Root>
{/snippet}

<div class="shrink-0 border-b border-border/70 px-2 pb-2 pt-2" data-review-toolbar>
  <div class="flex items-center gap-2">
    <ReviewScopeMenu {selection} commits={data?.commits ?? []} {onSelect} />
    {#if totals}
      <ReviewLineCounts
        additions={totals.additions}
        deletions={totals.deletions}
        class="text-[13px]"
      />
    {/if}
    <div class="flex-1"></div>
    {@render iconButton(m.common_actions_refresh(), onRefresh, undefined, RefreshCw, refreshing)}
    {@render iconButton(m.agents_review_toggle_tree(), onToggleTree, treeOpen, ListTree, false)}
  </div>

  {#if data}
    <p class="mt-1.5 flex min-w-0 items-center gap-1.5 px-1 text-xs text-muted-foreground">
      {#if repository}
        <span class="min-w-0 shrink truncate font-medium text-foreground/80"
          >{repository.fullName}</span
        >
        <span aria-hidden="true">·</span>
      {/if}
      {#if commit}
        <span class="shrink-0 font-mono">{commit.shortSha}</span>
        <span class="min-w-0 truncate">{commit.subject}</span>
      {:else}
        <span class="min-w-0 truncate font-mono">{data.head}</span>
        {#if data.scope === "branch"}
          <ArrowRight class="size-3 shrink-0" aria-hidden="true" />
          <span class="min-w-0 truncate font-mono">{data.base}</span>
        {/if}
      {/if}
    </p>
  {/if}
</div>
