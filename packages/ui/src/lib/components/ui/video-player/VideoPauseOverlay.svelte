<script lang="ts">
  import type { Snippet } from "svelte";
  import type { Emoji } from "#lib/components/emojiPicker/types.js";
  import type { VideoReactionPickerArgs, VideoReactionSource } from "./types.ts";
  import Plus from "@lucide/svelte/icons/plus";
  import { m } from "@reintersect/copy/messages";
  import { formatVideoTimestamp } from "@reintersect/effect/schema/videoMoments";
  import { Array } from "effect";
  import * as Drawer from "#lib/components/ui/drawer/index.js";
  import * as Popover from "#lib/components/ui/popover/index.js";
  import { cn } from "#lib/utils.js";
  import { dropEmoji } from "./dropEmoji.ts";
  import { FLOATING_SURFACE_CLASS } from "./glass.ts";

  interface Props {
    variant: "overlay" | "bar";
    timeMs: number;
    quickEmojis?: ReadonlyArray<string>;
    activeEmojis: ReadonlySet<string>;
    phone?: boolean;
    onReplyAt: () => void;
    onReact: (emoji: string, source: VideoReactionSource) => void;
    picker?: Snippet<[VideoReactionPickerArgs]>;
    scrubber?: { element: HTMLElement | null; fraction: number };
  }

  const {
    variant,
    timeMs,
    quickEmojis = ["❤️", "👍", "😂", "🎉", "👀"],
    activeEmojis,
    phone,
    onReplyAt,
    onReact,
    picker,
    scrubber,
  }: Props = $props();

  const BAR_QUICK_EMOJI_COUNT = 3;

  let pickerOpen = $state(false);

  const large = $derived(variant === "bar" || phone === true);
  const time = $derived(formatVideoTimestamp(timeMs));
  const visibleEmojis = $derived(
    variant === "bar" ? Array.take(quickEmojis, BAR_QUICK_EMOJI_COUNT) : quickEmojis,
  );

  const keepFocus = (event: MouseEvent) => {
    event.preventDefault();
  };

  const replyAt = (event: MouseEvent) => {
    event.stopPropagation();
    onReplyAt();
  };

  const reactQuick = (event: MouseEvent & { currentTarget: HTMLButtonElement }, emoji: string) => {
    event.stopPropagation();

    const adding = !activeEmojis.has(emoji);

    onReact(emoji, "overlay_quick");

    if (adding) {
      const target = scrubber?.element
        ? { element: scrubber.element, fraction: scrubber.fraction }
        : undefined;

      void dropEmoji({ source: event.currentTarget, emoji, target });
    }
  };

  const closePicker = () => {
    pickerOpen = false;
  };

  const reactPicked = (reactionKey: string) => {
    closePicker();
    onReact(reactionKey, "overlay_picker");
  };

  const pickerArgs = $derived<VideoReactionPickerArgs>({
    onSelect: reactPicked,
    close: closePicker,
    fullWidth: phone === true,
  });

  const ghostClass = $derived(
    cn(
      "inline-flex shrink-0 items-center justify-center rounded-full transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-muted",
      large ? "size-11 text-xl" : "size-8 text-base",
    ),
  );
</script>

{#snippet builtInPicker({ onSelect, fullWidth }: VideoReactionPickerArgs)}
  {#await import("#lib/components/emojiPicker/EmojiPicker.svelte") then { default: EmojiPicker }}
    <EmojiPicker
      {fullWidth}
      onSelect={(emoji: Emoji) => {
        const native = emoji.skins[0]?.native;
        if (native !== undefined) onSelect(native);
      }}
    />
  {/await}
{/snippet}

<div
  role="toolbar"
  aria-label={m.video_pause_overlay_label({ time })}
  class={cn(
    FLOATING_SURFACE_CLASS,
    "flex min-w-0 items-center gap-1 p-1 text-primary animate-in fade-in-0 slide-in-from-bottom-2 duration-[180ms] ease-out motion-reduce:slide-in-from-bottom-0",
    variant === "overlay"
      ? "absolute bottom-[calc(var(--video-chrome-height,52px)+6px)] left-2.5 z-10 w-max max-w-[calc(100%-1.25rem)]"
      : "static w-full max-w-full flex-nowrap rounded-xl",
  )}
>
  <button
    type="button"
    aria-label={m.video_transcript_row_reply_at({ time })}
    class={cn(
      "inline-flex shrink-0 items-center rounded-full bg-primary font-medium tabular-nums text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
      large ? "h-11 px-4 text-sm" : "h-8 px-3 text-[13px]",
    )}
    onmousedown={keepFocus}
    onclick={replyAt}
  >
    {m.video_transcript_row_reply_at({ time })}
  </button>
  {#each visibleEmojis as emoji (emoji)}
    <button
      type="button"
      aria-label={m.video_pause_overlay_react_with({ emoji })}
      aria-pressed={activeEmojis.has(emoji)}
      class={ghostClass}
      onmousedown={keepFocus}
      onclick={(event) => reactQuick(event, emoji)}
    >
      {emoji}
    </button>
  {/each}
  <Popover.Root bind:open={pickerOpen}>
    <Popover.Trigger>
      {#snippet child({ props })}
        <button
          {...props}
          type="button"
          aria-label={m.common_actions_add_reaction()}
          class={ghostClass}
          onmousedown={keepFocus}
        >
          <Plus class={large ? "size-5" : "size-4"} />
        </button>
      {/snippet}
    </Popover.Trigger>
    {#if phone}
      <Drawer.Root bind:open={pickerOpen}>
        <Drawer.Content class="max-h-[90dvh]">
          <Drawer.Title class="sr-only">{m.circles_reaction_picker_title()}</Drawer.Title>
          <div class="overflow-y-auto px-2 pb-0 pt-6">
            <div class="w-full max-w-full overflow-x-hidden">
              {@render (picker ?? builtInPicker)(pickerArgs)}
            </div>
          </div>
        </Drawer.Content>
      </Drawer.Root>
    {:else}
      <Popover.Content
        class="w-fit p-0"
        onOpenAutoFocus={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => event.preventDefault()}
      >
        {@render (picker ?? builtInPicker)(pickerArgs)}
      </Popover.Content>
    {/if}
  </Popover.Root>
</div>
