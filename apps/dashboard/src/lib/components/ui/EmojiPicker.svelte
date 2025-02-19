<script lang="ts">
  import { Picker } from "emoji-picker-element";
  import { Popover, Button, cn } from "@reintersect/ui";
  import type { EmojiClickEvent } from "emoji-picker-element/shared";
  import { onMount } from "svelte";

  type PickerOptions = NonNullable<ConstructorParameters<typeof Picker>[0]>;

  interface Props extends PickerOptions {
    class?: string;
    onEmojiClick?: (e: EmojiClickEvent) => void;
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
    ...props
  }: Props = $props();

  let pickerContainer: HTMLDivElement | undefined = $state();

  const handleEmojiClick = (e: EmojiClickEvent) => {
    value = e.detail.unicode;
    onEmojiClick?.(e);
    open = false;
  };

  const DEFAULT_EMOJIS = ["👋", "👍", "👏", "👐", "👋", "👾", "💻", "👫", "🌎", "📈"];

  onMount(() => {
    if (randomDefaultEmoji) {
      const randomEmoji = DEFAULT_EMOJIS[Math.floor(Math.random() * DEFAULT_EMOJIS.length)];
      value = randomEmoji;
    }
  });

  $effect(() => {
    const picker = new Picker({ ...props });

    if (pickerContainer) {
      pickerContainer.appendChild(picker);
    }

    picker.addEventListener("emoji-click", handleEmojiClick);

    return () => {
      picker.removeEventListener("emoji-click", handleEmojiClick);
      picker.remove();
    };
  });
</script>

<Popover.Root bind:open>
  <Popover.Trigger>
    {#snippet child({ props })}
      <Button {...formProps} {...props} variant="outline" class="aspect-square w-10">{value}</Button
      >
    {/snippet}
  </Popover.Trigger>
  <Popover.Content class="w-96 min-w-96">
    <div
      class={cn("h-full w-full", className)}
      bind:this={pickerContainer}
      id="emoji-picker-container-team"
    ></div>
  </Popover.Content>
</Popover.Root>

<style>
  #emoji-picker-container-team :global(emoji-picker) {
    width: 100%;
    --background: transparent;
    --border-color: transparent;
  }
</style>
