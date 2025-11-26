<script lang="ts">
  import { Popover } from "@reintersect/ui";
  import { EmojiPicker, type Emoji } from "@reintersect/ui/emojiPicker";
  import type { Snippet } from "svelte";

  interface Props {
    children: Snippet;
    open?: boolean;
    onEmojiClick?: (e: Emoji) => void;
  }

  let { children, open = $bindable(false), onEmojiClick = () => {} }: Props = $props();

  const handleEmojiClick = (e: Emoji) => {
    open = false;
    onEmojiClick(e);
  };
</script>

<Popover.Root bind:open>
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
