<script lang="ts">
  import type { Snippet } from "svelte";
  import type { EmojiPick } from "$lib/customEmoji";
  import { m } from "@reintersect/copy/messages";
  import { Drawer, mergeProps, Popover, useIsPhone } from "@reintersect/ui";
  import { flushSync } from "svelte";
  import WorkspaceEmojiPicker from "$lib/components/ui/WorkspaceEmojiPicker.svelte";

  interface Props {
    trigger: Snippet<[Record<string, unknown>]>;
    onPick: (pick: EmojiPick) => void;
    teamId?: string | null;
    open?: boolean;
    onOpenChange?: (open: boolean) => void;
  }

  let {
    trigger,
    onPick,
    teamId = null,
    open = $bindable(false),
    onOpenChange = () => {},
  }: Props = $props();

  const isPhone = useIsPhone();

  let picked = $state(false);
  let escaped = $state(false);
  let triggerElement = $state<HTMLButtonElement | null>(null);

  const handlePick = (pick: EmojiPick) => {
    picked = true;
    flushSync(() => {
      open = false;
    });
    onPick(pick);
  };

  const preserveEditorFocus = (event: Event) => event.preventDefault();
  const triggerProps = (props: Record<string, unknown>) =>
    mergeProps(props, { onpointerdown: preserveEditorFocus, onmousedown: preserveEditorFocus });

  const handleCloseAutoFocus = (event: Event) => {
    if (picked || escaped) event.preventDefault();
    if (escaped) triggerElement?.focus();
  };

  $effect(() => {
    if (open) {
      picked = false;
      escaped = false;
    }
  });
</script>

{#if isPhone.current}
  <Drawer.Root bind:open autoFocus {onOpenChange}>
    <Drawer.Trigger>
      {#snippet child({ props })}
        {@render trigger(triggerProps(props))}
      {/snippet}
    </Drawer.Trigger>
    <Drawer.Content
      class="pointer-events-auto max-h-[90%] overflow-clip pb-[max(0.5rem,var(--viewport-safe-bottom,0px))]"
      aria-describedby={undefined}
      onCloseAutoFocus={handleCloseAutoFocus}
    >
      <Drawer.Title class="sr-only">{m.common_actions_insert_emoji()}</Drawer.Title>
      <div class="min-h-0 overflow-y-auto px-2 pt-4">
        <WorkspaceEmojiPicker fullWidth surface="composer" {teamId} onPick={handlePick} />
      </div>
    </Drawer.Content>
  </Drawer.Root>
{:else}
  <Popover.Root bind:open {onOpenChange}>
    <Popover.Trigger bind:ref={triggerElement}>
      {#snippet child({ props })}
        {@render trigger(triggerProps(props))}
      {/snippet}
    </Popover.Trigger>
    <Popover.Content
      class="pointer-events-auto w-fit p-0"
      onOpenAutoFocus={(event) => event.preventDefault()}
      onCloseAutoFocus={handleCloseAutoFocus}
      onEscapeKeydown={(event) => (escaped = !event.defaultPrevented)}
    >
      <WorkspaceEmojiPicker surface="composer" {teamId} onPick={handlePick} />
    </Popover.Content>
  </Popover.Root>
{/if}
