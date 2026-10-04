<script lang="ts">
  import { Popover } from "@reintersect/ui";
  import { type Emoji, EmojiPicker } from "@reintersect/ui/emojiPicker";
  import { Array, Option } from "effect";

  interface Props {
    emoji: string;
    label: string;
    onPick: (emoji: string) => void;
  }

  const { emoji, label, onPick }: Props = $props();

  let open = $state(false);

  const pick = (picked: Emoji) => {
    open = false;
    Option.map(Array.head(picked.skins), ({ native }) => onPick(native));
  };
</script>

<Popover.Root bind:open>
  <Popover.Trigger>
    {#snippet child({ props })}
      <button
        {...props}
        type="button"
        class="-ml-1.5 inline-flex size-9 shrink-0 items-center justify-center rounded-md text-2xl leading-none transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-muted/60"
        aria-label={label}
      >
        {emoji}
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
