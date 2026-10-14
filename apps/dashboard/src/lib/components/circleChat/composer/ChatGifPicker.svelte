<script lang="ts">
  import type { Snippet } from "svelte";
  import type { KlipyGif } from "$lib/gifs/types";
  import { m } from "@reintersect/copy/messages";
  import { Drawer, mergeProps, Popover, useIsPhone } from "@reintersect/ui";
  import { flushSync } from "svelte";
  import GifPicker from "$lib/components/composer/GifPicker.svelte";

  interface Props {
    trigger: Snippet<[Record<string, unknown>]>;
    onPick: (gif: KlipyGif) => boolean;
    open?: boolean;
  }

  let { trigger, onPick, open = $bindable(false) }: Props = $props();

  const isPhone = useIsPhone();

  const handlePick = (gif: KlipyGif) => {
    flushSync(() => {
      open = false;
    });

    return onPick(gif);
  };

  const preserveEditorFocus = (event: Event) => event.preventDefault();
  const triggerProps = (props: Record<string, unknown>) =>
    mergeProps(props, { onpointerdown: preserveEditorFocus, onmousedown: preserveEditorFocus });
</script>

{#if isPhone.current}
  <Drawer.Root bind:open autoFocus>
    <Drawer.Trigger>
      {#snippet child({ props })}
        {@render trigger(triggerProps(props))}
      {/snippet}
    </Drawer.Trigger>
    <Drawer.Content
      class="pointer-events-auto h-[min(27.75rem,90%)] max-h-[90%] overflow-clip pb-[max(0.5rem,var(--viewport-safe-bottom,0px))]"
      aria-describedby={undefined}
    >
      <Drawer.Title class="sr-only">{m.circle_chat_composer_gif_picker_title()}</Drawer.Title>
      <div class="flex min-h-0 flex-1 flex-col overflow-hidden px-2 pt-4">
        <GifPicker onPick={handlePick} />
      </div>
    </Drawer.Content>
  </Drawer.Root>
{:else}
  <Popover.Root bind:open>
    <Popover.Trigger>
      {#snippet child({ props })}
        {@render trigger(triggerProps(props))}
      {/snippet}
    </Popover.Trigger>
    <Popover.Content
      class="pointer-events-auto flex max-h-[var(--bits-popover-content-available-height)] w-fit flex-col p-0"
      onOpenAutoFocus={(event) => event.preventDefault()}
      aria-label={m.circle_chat_composer_gif_picker_title()}
    >
      <div class="flex h-[24.75rem] min-h-0 w-[21.5rem] flex-col">
        <GifPicker onPick={handlePick} />
      </div>
    </Popover.Content>
  </Popover.Root>
{/if}
