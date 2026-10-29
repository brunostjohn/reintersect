<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import { type Emoji, EmojiPicker } from "@reintersect/ui/emojiPicker";
  import { cn } from "@reintersect/ui/utils";
  import { Array, Option, pipe } from "effect";
  import { STORY_BUBBLE_SURFACE_CLASS } from "#svelte/nodes/story/visual.ts";

  interface Props {
    onPick: (emoji: string) => void;
    onCancel: () => void;
  }

  const { onPick, onCancel }: Props = $props();

  const pick = (picked: Emoji) => {
    const native = pipe(
      Array.head(picked.skins),
      Option.map((skin) => skin.native),
    );

    if (Option.isSome(native)) onPick(native.value);
  };

  const cancelOnEscape = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;

    event.preventDefault();
    event.stopPropagation();
    onCancel();
  };

  const pickerKeys: Attachment<HTMLElement> = (element) => {
    element.querySelector<HTMLInputElement>("input")?.focus();
    element.addEventListener("keydown", cancelOnEscape);

    return () => element.removeEventListener("keydown", cancelOnEscape);
  };
</script>

<div
  class={cn(STORY_BUBBLE_SURFACE_CLASS, "overflow-hidden")}
  data-story-react-picker=""
  {@attach pickerKeys}
>
  <EmojiPicker onSelect={pick} />
</div>
