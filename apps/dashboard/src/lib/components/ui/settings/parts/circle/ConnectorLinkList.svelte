<script lang="ts" module>
  import type { ConnectorHistoryDays } from "@reintersect/effect/schema";
  import type { ConnectorImportRow } from "./connectorRows";

  export interface ConnectorLinkListRow {
    readonly externalId: string;
    readonly checked: boolean;
    readonly importRow: ConnectorImportRow | undefined;
    readonly inherited: boolean;
    readonly commentsBack: boolean;
    readonly showsCommentBack: boolean;
    readonly switchLabel: string;
  }

  export interface ConnectorLinkListChrome {
    isPending: (externalId: string) => boolean;
    status: "loading" | "failed" | "ready";
    historyDays: ConnectorHistoryDays;
    paid: boolean;
    ontoggle: (externalId: string, linked: boolean) => void;
    oncommentback: (externalId: string, enabled: boolean) => void;
    onhistorydays: (days: ConnectorHistoryDays) => void;
    onretry: () => void;
    chrome?: "framed" | "bare";
  }
</script>

<script lang="ts" generics="Row extends ConnectorLinkListRow">
  import type { Snippet } from "svelte";
  import MessageSquareOff from "@lucide/svelte/icons/message-square-off";
  import MessageSquareReply from "@lucide/svelte/icons/message-square-reply";
  import { m } from "@reintersect/copy/messages";
  import { Button, Skeleton, Switch, Tooltip } from "@reintersect/ui";
  import ConnectorHistorySelect from "./ConnectorHistorySelect.svelte";
  import ConnectorImportProgress from "./ConnectorImportProgress.svelte";

  const LISTED_ROW_LIMIT = 8;
  const SKELETON_ROWS = 4;

  interface Props extends ConnectorLinkListChrome {
    rows: readonly Row[];
    title: string;
    subtitle: string;
    failedLine: string;
    emptyLine: string;
    commentBackNoun: string;
    itemNoun: string;
    itemNounPlural: string;
    skeletonPrimary: string;
    skeletonMeta: string;
    lead: Snippet<[Row]>;
    label: Snippet<[Row, string]>;
    meta: Snippet<[Row, string]>;
  }

  const {
    rows,
    title,
    subtitle,
    failedLine,
    emptyLine,
    commentBackNoun,
    itemNoun,
    itemNounPlural,
    skeletonPrimary,
    skeletonMeta,
    isPending,
    status,
    historyDays,
    paid,
    ontoggle,
    oncommentback,
    onhistorydays,
    onretry,
    chrome = "framed",
    lead,
    label,
    meta,
  }: Props = $props();

  const listId = $props.id();

  let showAll = $state(false);
  const listed = $derived(showAll ? rows : rows.slice(0, LISTED_ROW_LIMIT));
  const remaining = $derived(Math.max(rows.length - LISTED_ROW_LIMIT, 0));
  const linkedCount = $derived(rows.filter((row) => row.checked).length);
  const countLabel = $derived(
    linkedCount === 0
      ? m.common_labels_none_linked()
      : m.settings_circle_link_list_linked_count({ linkedCount, total: rows.length }),
  );
  const showAllLabel = $derived.by(() => {
    if (showAll) return m.common_actions_show_fewer();

    return m.settings_circle_link_list_show_more({ count: remaining, itemNoun, itemNounPlural });
  });
</script>

<Tooltip.Provider>
  <section
    class={chrome === "framed"
      ? "overflow-hidden rounded-xl border border-muted-foreground/20"
      : "overflow-hidden"}
  >
    {#if chrome === "framed"}
      <header class="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-4 sm:px-5">
        <div class="min-w-0 flex-1 basis-48">
          <h2 class="text-sm font-medium">{title}</h2>
          <p class="mt-px text-[13px] text-muted-foreground">{subtitle}</p>
        </div>
        {#if status === "ready" && rows.length > 0}
          <div class="ml-auto flex shrink-0 items-center gap-2">
            <p class="text-xs leading-tight tabular-nums text-muted-foreground">{countLabel}</p>
            <ConnectorHistorySelect value={historyDays} {paid} onchange={onhistorydays} />
          </div>
        {/if}
      </header>
    {/if}

    {#if status === "loading"}
      <ul class="divide-y divide-border/60 border-t border-border/60">
        {#each Array.from({ length: SKELETON_ROWS }, (_, index) => index) as row (row)}
          <li class="flex min-h-11 items-center gap-3 px-4 py-2 sm:px-5">
            <Skeleton class="size-7 shrink-0 rounded-md" />
            <div class="flex min-w-0 flex-1 flex-col gap-0.5">
              <Skeleton class="h-4 {skeletonPrimary}" />
              <Skeleton class="h-3 {skeletonMeta}" />
            </div>
            <Skeleton class="h-6 w-11 shrink-0 rounded-full" />
          </li>
        {/each}
      </ul>
    {:else if status === "failed"}
      <div class="border-t border-border/60 px-4 py-4 sm:px-5">
        <p class="text-[13px] text-muted-foreground" role="status">{failedLine}</p>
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
        <p class="text-[13px] text-muted-foreground" role="status">{emptyLine}</p>
      </div>
    {:else}
      <ul class="divide-y divide-border/60 border-t border-border/60">
        {#each listed as row (row.externalId)}
          {@const rowId = `${listId}-${row.externalId}`}
          <li
            class="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 transition-colors hover:bg-muted/40 sm:px-5"
          >
            {@render lead(row)}
            <div class="min-w-0 flex-1">
              {@render label(row, rowId)}
              <p
                class="flex items-center gap-1.5 overflow-hidden text-[11px] leading-tight text-muted-foreground"
              >
                {@render meta(row, rowId)}
                {#if row.inherited}
                  <span class="shrink-0" aria-hidden="true">·</span>
                  <span class="shrink-0">{m.common_labels_linked_for_everyone()}</span>
                {/if}
                {#if row.importRow}
                  <span class="shrink-0" aria-hidden="true">·</span>
                  <ConnectorImportProgress row={row.importRow} class="min-w-0" />
                {/if}
              </p>
            </div>
            <div class="flex shrink-0 items-center gap-2">
              {#if row.showsCommentBack}
                <Tooltip.Root delayDuration={500}>
                  <Tooltip.Trigger>
                    {#snippet child({ props: triggerProps })}
                      <Button
                        {...triggerProps}
                        variant="ghost"
                        size="icon"
                        class="h-8 w-8 [&_svg]:size-3.5 {row.commentsBack
                          ? 'text-foreground'
                          : 'text-muted-foreground'}"
                        aria-label={m.settings_circle_link_list_comment_back_label({ commentBackNoun })}
                        aria-pressed={row.commentsBack}
                        disabled={isPending(row.externalId)}
                        onclick={() => oncommentback(row.externalId, !row.commentsBack)}
                      >
                        {#if row.commentsBack}
                          <MessageSquareReply strokeWidth={1.75} />
                        {:else}
                          <MessageSquareOff strokeWidth={1.75} />
                        {/if}
                      </Button>
                    {/snippet}
                  </Tooltip.Trigger>
                  <Tooltip.Content>
                    {row.commentsBack
                      ? m.settings_circle_link_list_commenting_back({ commentBackNoun })
                      : m.settings_circle_link_list_not_commenting_back({ commentBackNoun })}
                  </Tooltip.Content>
                </Tooltip.Root>
              {/if}
              <Switch
                id={rowId}
                aria-label={row.switchLabel}
                checked={row.checked}
                disabled={isPending(row.externalId) || row.inherited}
                onCheckedChange={(checked) => ontoggle(row.externalId, checked)}
              />
            </div>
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
</Tooltip.Provider>
