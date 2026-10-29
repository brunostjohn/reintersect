<script lang="ts">
  import type { StoryEmojiFrame } from "#svelte/nodes/story/types.ts";
  import Smile from "@lucide/svelte/icons/smile";
  import { m } from "@reintersect/copy/messages";
  import * as Popover from "@reintersect/ui/components/Popover";
  import { type Emoji, EmojiPicker } from "@reintersect/ui/emojiPicker";
  import { cn } from "@reintersect/ui/utils";
  import { Array, Option, pipe } from "effect";

  interface Props {
    emoji: string | null;
    editable: boolean;
    frame?: StoryEmojiFrame;
    onPick?: (emoji: string) => void;
  }

  const { emoji, editable, frame = "bare", onPick }: Props = $props();

  let open = $state(false);

  const boxClass = $derived(
    cn(
      "inline-flex shrink-0 items-center justify-center",
      frame === "boxed"
        ? "size-[1lh] rounded-lg border border-border/70 bg-muted/50"
        : "h-[1lh] w-[1.25em] rounded-md",
    ),
  );
  const glyphClass = $derived(
    frame === "boxed" ? "text-[0.8em] leading-none" : "text-[1.1em] leading-none",
  );

  const pick = (picked: Emoji) => {
    open = false;

    const next = pipe(
      Array.head(picked.skins),
      Option.map((skin) => skin.native),
      Option.filter((native) => native !== emoji),
    );

    if (Option.isSome(next)) onPick?.(next.value);
  };
</script>

{#snippet glyph()}
  {#if emoji}
    <span class={glyphClass}>{emoji}</span>
  {:else}
    <Smile
      class="pointer-events-none size-[0.8em] text-muted-foreground/60 transition-colors group-hover/emoji:text-muted-foreground"
      aria-hidden="true"
    />
  {/if}
{/snippet}

{#if editable && onPick}
  <Popover.Root bind:open>
    <Popover.Trigger>
      {#snippet child({ props })}
        <button
          {...props}
          type="button"
          contenteditable="false"
          data-rei-copy-ignore
          class={cn(
            boxClass,
            "group/emoji cursor-pointer outline-none transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-muted/60",
          )}
          aria-label={m.editor_stories_emoji_change()}
        >
          {@render glyph()}
        </button>
      {/snippet}
    </Popover.Trigger>
    <Popover.Content
      class="w-fit p-0"
      align="start"
      onOpenAutoFocus={(event) => event.preventDefault()}
    >
      <EmojiPicker onSelect={pick} />
    </Popover.Content>
  </Popover.Root>
{:else}
  <span class={boxClass} data-rei-copy-ignore>{@render glyph()}</span>
{/if}
