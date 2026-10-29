<script lang="ts">
  import type { StoryThreadRefusal } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { COMPACT_MENU_CONTENT_CLASS, cn, Drawer, Popover, useIsPhone } from "@reintersect/ui";
  import FindThreadForm from "./FindThreadForm.svelte";

  interface Props {
    open?: boolean;
    prompt?: string;
    anchor: HTMLElement | null;
    refusal: StoryThreadRefusal | null;
    pending: boolean;
    onsubmit: (prompt: string) => void;
  }

  let {
    open = $bindable(false),
    prompt = $bindable(""),
    anchor,
    refusal,
    pending,
    onsubmit,
  }: Props = $props();

  const phone = useIsPhone();

  const returnFocus = (event: Event) => {
    event.preventDefault();
    anchor?.focus({ preventScroll: true });
  };
</script>

{#if phone.current}
  <Drawer.Root bind:open>
    <Drawer.Content data-find-thread="">
      <Drawer.Title class="sr-only">{m.stories_thread_find()}</Drawer.Title>
      <FindThreadForm bind:prompt {refusal} {pending} {onsubmit} class="px-4 pb-6 pt-2" />
    </Drawer.Content>
  </Drawer.Root>
{:else}
  <Popover.Root bind:open>
    <Popover.Content
      customAnchor={anchor}
      side="bottom"
      align="end"
      sideOffset={6}
      collisionPadding={8}
      aria-label={m.stories_thread_find()}
      class={cn(COMPACT_MENU_CONTENT_CLASS, "w-80 p-2")}
      onCloseAutoFocus={returnFocus}
      data-find-thread=""
    >
      <FindThreadForm bind:prompt {refusal} {pending} {onsubmit} />
    </Popover.Content>
  </Popover.Root>
{/if}
