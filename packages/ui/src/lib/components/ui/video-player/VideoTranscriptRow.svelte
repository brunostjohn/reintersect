<script lang="ts">
  import type { VideoCue } from "./types.ts";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import Quote from "@lucide/svelte/icons/quote";
  import Reply from "@lucide/svelte/icons/reply";
  import { m } from "@reintersect/copy/messages";
  import { formatVideoTimestamp } from "@reintersect/effect/schema/videoMoments";
  import { Button } from "#lib/components/ui/button/index.js";
  import { cn } from "#lib/utils.js";

  interface Props {
    cue: VideoCue;
    active: boolean;
    phone: boolean;
    revealed: boolean;
    onSeek: (ms: number) => void;
    onReveal: (seq: number) => void;
    onQuote?: (cue: VideoCue) => void;
    onReplyHere?: (cue: VideoCue) => void;
  }

  const { cue, active, phone, revealed, onSeek, onReveal, onQuote, onReplyHere }: Props = $props();

  const timestamp = $derived(formatVideoTimestamp(cue.startMs));
  const hasActions = $derived(onQuote !== undefined || onReplyHere !== undefined);

  const actionClass = $derived(
    cn(
      "text-muted-foreground hover:text-foreground focus-visible:ring-offset-0",
      phone ? "size-11 [&_svg]:size-4" : "size-7 [&_svg]:size-3.5",
    ),
  );
</script>

<div
  class={cn(
    "group flex items-start rounded-md transition-colors",
    active ? "bg-muted/50" : "hover:bg-muted/30",
  )}
  data-active={active || undefined}
>
  <button
    type="button"
    class="flex min-w-0 flex-1 items-baseline gap-3 rounded-md px-2 py-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
    aria-current={active || undefined}
    onclick={() => onSeek(cue.startMs)}
  >
    <span class="min-w-9 shrink-0 text-[11px] font-medium tabular-nums text-muted-foreground">
      {timestamp}
    </span>
    <span class="min-w-0 flex-1 text-[13px] leading-[1.4]">{cue.text}</span>
  </button>
  {#if hasActions}
    <div
      class={cn(
        "flex shrink-0 items-center pr-1",
        !phone &&
          "py-0.5 [@media(hover:hover)]:opacity-0 group-focus-within:opacity-100 group-hover:opacity-100",
      )}
    >
      {#if phone && !revealed}
        <Button
          variant="ghost"
          size="icon"
          class={actionClass}
          aria-label={m.video_transcript_row_show_actions({ time: timestamp })}
          onclick={(event: MouseEvent) => {
            event.stopPropagation();
            onReveal(cue.seq);
          }}
        >
          <Ellipsis />
        </Button>
      {:else}
        {#if onQuote}
          <Button
            variant="ghost"
            size="icon"
            class={actionClass}
            aria-label={m.video_transcript_row_quote()}
            onclick={(event: MouseEvent) => {
              event.stopPropagation();
              onQuote(cue);
            }}
          >
            <Quote />
          </Button>
        {/if}
        {#if onReplyHere}
          <Button
            variant="ghost"
            size="icon"
            class={actionClass}
            aria-label={m.video_transcript_row_reply_at({ time: timestamp })}
            onclick={(event: MouseEvent) => {
              event.stopPropagation();
              onReplyHere(cue);
            }}
          >
            <Reply />
          </Button>
        {/if}
      {/if}
    </div>
  {/if}
</div>
