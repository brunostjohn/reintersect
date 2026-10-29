<script lang="ts">
  import type { Snippet } from "svelte";
  import type { StoryEmojiFrame } from "#svelte/nodes/story/types.ts";
  import { m } from "@reintersect/copy/messages";
  import { Option, pipe, Schema } from "effect";
  import { STORY_TITLE_ROW_CLASS } from "#svelte/nodes/story/visual.ts";
  import StoryEmojiButton from "./StoryEmojiButton.svelte";

  interface Props {
    emoji?: unknown;
    empty?: boolean;
    editable?: boolean;
    emojiFrame?: StoryEmojiFrame;
    contentAttributes?: Record<string, string>;
    onEmojiPick?: (emoji: string) => void;
    children?: Snippet;
  }

  const {
    emoji,
    empty = false,
    editable = false,
    emojiFrame = "bare",
    contentAttributes,
    onEmojiPick,
    children,
  }: Props = $props();

  const emojiValue = $derived(
    pipe(Schema.decodeUnknownOption(Schema.NonEmptyTrimmedString)(emoji), Option.getOrNull),
  );
</script>

<div class={STORY_TITLE_ROW_CLASS} data-story-title-row="">
  <StoryEmojiButton emoji={emojiValue} {editable} frame={emojiFrame} onPick={onEmojiPick} />
  <div class="relative min-w-0 flex-1">
    <h1 class="m-0 min-h-[1lh] whitespace-break-spaces break-words" {...contentAttributes}>
      {@render children?.()}
    </h1>
    {#if empty}
      <span
        class="pointer-events-none absolute inset-x-0 top-0 select-none truncate text-muted-foreground"
        contenteditable="false"
        aria-hidden="true"
        data-rei-copy-ignore
      >
        {m.editor_stories_title_placeholder()}
      </span>
    {/if}
  </div>
</div>
