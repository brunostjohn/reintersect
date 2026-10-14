<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { provideFacehashDetail } from "@reintersect/facehash";
  import { Button, IsPhone } from "@reintersect/ui";
  import { page } from "$app/state";
  import ViewLoadError from "$lib/components/circleChat/board/ViewLoadError.svelte";
  import { NO_CONVERSATIONS_FILTERS } from "$lib/components/circleChat/conversations/conversationsFilters";
  import { paneHref } from "$lib/components/circleChat/pane/paneUrls";
  import CircleViewPlaceholder from "$lib/components/circleChat/shell/CircleViewPlaceholder.svelte";
  import { useConversationTable } from "./conversationTable.svelte";
  import TableGrid from "./TableGrid.svelte";
  import TableList from "./TableList.svelte";
  import TableSkeleton from "./TableSkeleton.svelte";
  import TableToolbar from "./TableToolbar.svelte";

  interface Props {
    teamId: string;
    teamSlug: string;
  }

  const { teamId, teamSlug }: Props = $props();

  const isPhone = new IsPhone();
  provideFacehashDetail("light");
  const table = useConversationTable(() => ({ teamId, teamSlug }));

  const hrefFor = (postId: string) =>
    paneHref({ url: page.url, teamSlug, postId, canonical: false });
</script>

<section
  aria-label={m.circle_chat_shell_nav_table()}
  class="flex h-full min-h-0 flex-col"
  data-circle-chat-view="table"
  data-load-state={table.loadState}
>
  {#if table.loadState !== "empty"}
    <TableToolbar {table} phone={isPhone.current} />
  {/if}

  <div class="min-h-0 flex-1">
    {#if table.loadState === "ready"}
      {#if isPhone.current}
        <TableList {table} {hrefFor} />
      {:else}
        <TableGrid {table} {hrefFor} />
      {/if}
    {:else if table.loadState === "error"}
      <ViewLoadError message={m.circle_chat_views_table_load_failed()} onretry={table.retry} />
    {:else if table.loadState === "noMatch"}
      <div
        class="flex h-full min-h-0 flex-col items-center justify-center gap-3 px-6 py-16 text-center"
      >
        <div class="flex max-w-xs flex-col gap-1">
          <p class="text-sm font-medium text-foreground">
            {m.circle_chat_views_conversations_empty_filtered()}
          </p>
          <p class="text-pretty text-[13px] leading-5 text-muted-foreground">
            {m.circle_chat_views_conversations_empty_filtered_body()}
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          class="h-8 text-[13px]"
          onclick={() => table.setFilters(NO_CONVERSATIONS_FILTERS)}
        >
          {m.circle_chat_views_conversations_clear_filters()}
        </Button>
      </div>
    {:else if table.loadState === "empty"}
      <CircleViewPlaceholder view="table" />
    {:else}
      <TableSkeleton columns={table.columns} phone={isPhone.current} />
    {/if}
  </div>
</section>
