<script lang="ts">
  import { Popover, Button } from "@reintersect/ui";
  import { EmojiPicker, type Emoji } from "@reintersect/ui/emojiPicker";
  import { onMount } from "svelte";

  interface Props {
    class?: string;
    onEmojiClick?: (e: Emoji) => void;
    randomDefaultEmoji?: boolean;
    open?: boolean;
    value?: string | undefined;
    formProps?: object;
  }

  let {
    class: className,
    onEmojiClick,
    formProps = {},
    randomDefaultEmoji = true,
    value = $bindable(undefined),
    open = $bindable(false),
  }: Props = $props();

  const handleEmojiClick = (e: Emoji) => {
    onEmojiClick?.(e);
    open = false;
    value = e.skins[0].native;
  };

  const DEFAULT_EMOJIS = ["👋", "👍", "👏", "👐", "👋", "👾", "💻", "👫", "🌎", "📈"];

  onMount(() => {
    if (randomDefaultEmoji) {
      const randomEmoji = DEFAULT_EMOJIS[Math.floor(Math.random() * DEFAULT_EMOJIS.length)];
      value = randomEmoji;
    }
  });
</script>

<Popover.Root bind:open>
  <Popover.Trigger>
    {#snippet child({ props })}
      <Button {...formProps} {...props} variant="outline" class="aspect-square w-10">{value}</Button
      >
    {/snippet}
  </Popover.Trigger>
  <Popover.Content
    class="w-fit p-0"
    onOpenAutoFocus={(e) => {
      e.preventDefault();
    }}
  >
    <EmojiPicker onSelect={handleEmojiClick} />
  </Popover.Content>
</Popover.Root>
