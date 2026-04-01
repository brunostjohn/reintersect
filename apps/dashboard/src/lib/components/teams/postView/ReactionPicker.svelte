<script lang="ts">
  import type { Snippet } from "svelte";
  import { Popover } from "@reintersect/ui";
  import { type Emoji, EmojiPicker } from "@reintersect/ui/emojiPicker";

  interface Props {
    children: Snippet;
    open?: boolean;
    onEmojiClick?: (e: Emoji) => void;
    onOpenChange?: (open: boolean) => void;
  }

  let {
    children,
    open = $bindable(false),
    onEmojiClick = () => {},
    onOpenChange = () => {},
  }: Props = $props();

  const handleEmojiClick = (e: Emoji) => {
    open = false;
    onEmojiClick(e);
  };
</script>

<Popover.Root bind:open {onOpenChange}>
  {@render children()}
  <Popover.Content
    class="w-fit p-0"
    onOpenAutoFocus={(e) => {
      e.preventDefault();
    }}
    onCloseAutoFocus={(e) => {
      e.preventDefault();
    }}
  >
    <EmojiPicker onSelect={handleEmojiClick} />
  </Popover.Content>
</Popover.Root>
