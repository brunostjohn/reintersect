<script lang="ts">
  import type { Snippet } from "svelte";
  import { Drawer, Popover, useIsPhone } from "@reintersect/ui";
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

  const isPhone = useIsPhone();

  const handleEmojiClick = (e: Emoji) => {
    open = false;
    onEmojiClick(e);
  };
</script>

<Popover.Root bind:open {onOpenChange}>
  {@render children()}
  {#if isPhone.current}
    <Drawer.Root bind:open>
      <Drawer.Content class="max-h-[90dvh]">
        <Drawer.Title class="sr-only">Choose reaction</Drawer.Title>
        <div class="overflow-y-auto px-2 pb-0 pt-6">
          <div class="w-full max-w-full overflow-x-hidden">
            <EmojiPicker fullWidth onSelect={handleEmojiClick} />
          </div>
        </div>
      </Drawer.Content>
    </Drawer.Root>
  {:else}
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
  {/if}
</Popover.Root>
