<script lang="ts">
  import type { ViewerNeighbour, ViewReplyRow } from "./types";
  import { m } from "@reintersect/copy/messages";
  import Separator from "@reintersect/ui/components/Separator";
  import { cn } from "@reintersect/ui/utils";
  import ViewerEventRow from "./ViewerEventRow.svelte";
  import ViewerReply from "./ViewerReply.svelte";
  import { useViewerContent } from "./viewerContentStore.svelte";
  import { eventLinks, isViewerEvent, replyBlockEdges } from "./viewerPages";

  interface Props {
    row: ViewReplyRow;
    previous: ViewerNeighbour<ViewReplyRow>;
    next: ViewerNeighbour<ViewReplyRow>;
    conversationTitle?: string;
  }

  const { row, previous, next, conversationTitle }: Props = $props();

  const viewer = useViewerContent();
</script>

<svelte:boundary onerror={(error) => viewer?.reportError(error)}>
  {#if isViewerEvent(row)}
    {@const links = eventLinks({ previous, next })}
    <ViewerEventRow
      event={row}
      {conversationTitle}
      linksToPrevious={links.linksToPrevious}
      linksToNext={links.linksToNext}
    />
  {:else}
    {@const edges = replyBlockEdges({ row, previous, next })}
    <div class={cn("w-full", edges.start && "pt-2", edges.end && "pb-2")}>
      <div
        class={cn(
          "relative flex flex-col border-x bg-muted/50 [--thread-edge-strong:color-mix(in_srgb,theme(colors.card.foreground)_25%,transparent)] [--thread-edge:color-mix(in_srgb,theme(colors.card.foreground)_15%,transparent)] [--thread-rule:color-mix(in_srgb,theme(colors.card.foreground)_10%,transparent)] [--thread-surface:color-mix(in_srgb,theme(colors.muted.DEFAULT)_50%,theme(colors.background))]",
          edges.start && "rounded-t-3xl border-t",
          edges.end && "rounded-b-3xl border-b",
        )}
        data-permalink-ring=""
        data-testid="connect-viewer-reply-block"
      >
        {#if !edges.start}
          <Separator />
        {/if}
        <ViewerReply reply={row} nested={row.depth === 1} />
      </div>
    </div>
  {/if}

  {#snippet failed()}
    <p
      class="px-4 py-3 text-[13px] leading-5 text-muted-foreground"
      data-testid="connect-viewer-row-failed"
    >
      {m.connect_viewer_reply_render_failed()}
    </p>
  {/snippet}
</svelte:boundary>
