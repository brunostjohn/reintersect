<script lang="ts">
  import type { CustomEmojiPickSurface } from "@reintersect/tiptap-svelte";
  import type { Snippet } from "svelte";
  import type { CallViewerKind } from "$lib/components/calls/types";
  import type { EmojiPick } from "$lib/customEmoji";
  import { m } from "@reintersect/copy/messages";
  import { Drawer, mergeProps, Popover, useIsPhone } from "@reintersect/ui";
  import { EmojiPicker } from "@reintersect/ui/emojiPicker";
  import { flushSync } from "svelte";
  import WorkspaceEmojiPicker from "$lib/components/ui/WorkspaceEmojiPicker.svelte";

  interface Props {
    viewer: CallViewerKind;
    surface: CustomEmojiPickSurface;
    trigger: Snippet<[Record<string, unknown>]>;
    onPick: (pick: EmojiPick) => void;
    teamId?: string | null;
    open?: boolean;
  }

  let {
    viewer,
    surface,
    trigger,
    onPick,
    teamId = null,
    open = $bindable(false),
  }: Props = $props();

  const isPhone = useIsPhone();

  let picked = $state(false);

  const title = $derived(
    surface === "reaction" ? m.circles_reaction_picker_title() : m.common_actions_insert_emoji(),
  );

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
    if (picked) event.preventDefault();
    picked = false;
  };
</script>

{#snippet picker(fullWidth: boolean)}
  {#if viewer === "member"}
    <WorkspaceEmojiPicker {fullWidth} {surface} {teamId} onPick={handlePick} />
  {:else}
    <EmojiPicker {fullWidth} onSelect={(emoji) => handlePick({ kind: "standard", emoji })} />
  {/if}
{/snippet}

{#if isPhone.current}
  <Drawer.Root bind:open autoFocus>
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
      <Drawer.Title class="sr-only">{title}</Drawer.Title>
      <div class="min-h-0 overflow-y-auto px-2 pt-4">
        {@render picker(true)}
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
      class="pointer-events-auto w-fit p-0"
      aria-label={title}
      onOpenAutoFocus={(event) => event.preventDefault()}
      onCloseAutoFocus={handleCloseAutoFocus}
    >
      {@render picker(false)}
    </Popover.Content>
  </Popover.Root>
{/if}
