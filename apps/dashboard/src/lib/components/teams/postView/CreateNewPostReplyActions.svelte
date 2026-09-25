<script lang="ts">
  import type { EmojiPick } from "$lib/customEmoji";
  import Gavel from "@lucide/svelte/icons/gavel";
  import Paperclip from "@lucide/svelte/icons/paperclip";
  import SmilePlus from "@lucide/svelte/icons/smile-plus";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, Drawer, mergeProps, Popover, Tooltip, useIsPhone } from "@reintersect/ui";
  import { flushSync } from "svelte";
  import ReplySendButton from "$lib/components/teams/postView/ReplySendButton.svelte";
  import WorkspaceEmojiPicker from "$lib/components/ui/WorkspaceEmojiPicker.svelte";
  import { testIdProps } from "$lib/utils";

  interface Props {
    onSend: () => void;
    onAttachFile: () => void;
    onInsertEmoji: (pick: EmojiPick) => void;
    teamId?: string | null;
    readyToSend: boolean;
    sendsOnEnter: boolean;
    resolveOnSend?: boolean;
    canResolve?: boolean;
    expanded?: boolean;
    active?: boolean;
    class?: string;
  }

  let {
    onSend,
    onAttachFile,
    onInsertEmoji,
    teamId = null,
    readyToSend,
    sendsOnEnter = false,
    resolveOnSend = $bindable(false),
    canResolve = false,
    expanded = true,
    active = $bindable(false),
    class: className,
  }: Props = $props();

  const isPhone = useIsPhone();

  let emojiPickerOpen = $state(false);
  let secondaryActionsActive = $state(false);
  let emojiSelected = $state(false);

  $effect(() => {
    active = emojiPickerOpen || secondaryActionsActive;
  });

  const resolveTooltip = $derived(
    resolveOnSend ? m.circles_reply_send_and_resolve() : m.circles_reply_resolve_with_this_reply(),
  );

  const handleEmojiSelect = (pick: EmojiPick) => {
    emojiSelected = true;
    flushSync(() => {
      emojiPickerOpen = false;
    });
    onInsertEmoji(pick);
  };

  const handleEmojiCloseAutoFocus = (event: Event) => {
    if (emojiSelected) event.preventDefault();
    emojiSelected = false;
  };

  const preserveEditorFocus = (event: MouseEvent) => {
    event.preventDefault();
  };
</script>

{#snippet emojiTrigger(props: Record<string, unknown>)}
  <Button
    {...props}
    variant="ghost"
    class="composer-action relative size-6 rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    size="icon"
    aria-label={m.common_actions_insert_emoji()}
  >
    <SmilePlus />
  </Button>
{/snippet}

<div
  class={cn("reply-actions mt-auto flex w-full items-center justify-between gap-3 @md:gap-2", className)}
>
  <div class="composer-toolbar flex shrink-0 items-center gap-3 @md:gap-2">
    <Button
      variant="ghost"
      class="composer-action relative size-6 rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      size="icon"
      aria-label={m.composer_attach_file()}
      onpointerdown={preserveEditorFocus}
      onmousedown={preserveEditorFocus}
      onclick={onAttachFile}
    >
      <Paperclip />
    </Button>
    <div
      class="secondary-actions"
      class:secondary-actions-visible={expanded}
      onfocusin={() => (secondaryActionsActive = true)}
      onfocusout={(event) => {
        secondaryActionsActive =
          event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget);
      }}
    >
      {#if isPhone.current}
        <Drawer.Root
          bind:open={emojiPickerOpen}
          autoFocus
          onOpenChange={(open) => {
            if (open || emojiSelected) return;

            secondaryActionsActive = true;
          }}
        >
          <Drawer.Trigger>
            {#snippet child({ props })}
              {@render emojiTrigger(props)}
            {/snippet}
          </Drawer.Trigger>
          <Drawer.Content
            class="pointer-events-auto max-h-[90dvh] overflow-hidden pb-[max(0.5rem,env(safe-area-inset-bottom))]"
            aria-describedby={undefined}
            onCloseAutoFocus={handleEmojiCloseAutoFocus}
          >
            <Drawer.Title class="sr-only">{m.common_actions_insert_emoji()}</Drawer.Title>
            <div class="min-h-0 overflow-y-auto px-2 pt-4">
              <WorkspaceEmojiPicker
                fullWidth
                surface="composer"
                {teamId}
                onPick={handleEmojiSelect}
              />
            </div>
          </Drawer.Content>
        </Drawer.Root>
      {:else}
        <Popover.Root bind:open={emojiPickerOpen}>
          <Popover.Trigger>
            {#snippet child({ props })}
              {@render emojiTrigger(props)}
            {/snippet}
          </Popover.Trigger>
          <Popover.Content
            class="pointer-events-auto w-fit p-0"
            onOpenAutoFocus={(event) => event.preventDefault()}
            onCloseAutoFocus={handleEmojiCloseAutoFocus}
          >
            <WorkspaceEmojiPicker surface="composer" {teamId} onPick={handleEmojiSelect} />
          </Popover.Content>
        </Popover.Root>
      {/if}
      {#if canResolve}
        <Tooltip.Root delayDuration={700}>
          <Tooltip.Trigger>
            {#snippet child({ props })}
              <Button
                {...mergeProps(props, {
                  onclick: () => (resolveOnSend = !resolveOnSend),
                  onpointerdown: preserveEditorFocus,
                  onmousedown: preserveEditorFocus,
                })}
                {...testIdProps("replyAndResolveToggle")}
                variant="ghost"
                size="icon"
                aria-pressed={resolveOnSend}
                aria-label={m.circles_reply_resolve_with_reply()}
                class={cn(
                  "composer-action resolve-toggle relative h-6 w-auto gap-0 rounded-full p-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  resolveOnSend
                    ? "bg-muted text-brand-400 hover:bg-muted/70 hover:text-brand-400"
                    : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                )}
              >
                <span class="grid h-full place-items-center"><Gavel /></span>
                <span class="resolve-label min-w-0 overflow-hidden" aria-hidden="true">
                  <span
                    class="block whitespace-nowrap pr-2 text-xs font-normal text-muted-foreground"
                  >
                    <span class="@md:hidden">{m.circles_resolve_action()}</span>
                    <span class="hidden @md:inline">{m.circles_reply_and_resolve()}</span>
                  </span>
                </span>
              </Button>
            {/snippet}
          </Tooltip.Trigger>
          <Tooltip.Content>
            <p>{resolveTooltip}</p>
          </Tooltip.Content>
        </Tooltip.Root>
      {/if}
    </div>
  </div>
  <div class="composer-send flex shrink-0">
    <ReplySendButton {onSend} {readyToSend} {sendsOnEnter} {resolveOnSend} />
  </div>
</div>

<style>
  .secondary-actions {
    display: flex;
    align-items: center;
    column-gap: inherit;
    opacity: 0;
    visibility: hidden;
    transition:
      opacity 120ms,
      visibility 0s 120ms;
  }

  .secondary-actions-visible {
    opacity: 1;
    visibility: visible;
    transition-delay: 0s;
  }

  .reply-actions :global(.composer-action),
  .composer-send {
    pointer-events: auto;
  }

  .reply-actions {
    --composer-control-size: 2rem;
    --composer-icon-size: 1.25rem;
    --composer-hit-outset: 0px;
  }

  .reply-actions :global(.composer-action) {
    width: var(--composer-control-size);
    height: var(--composer-control-size);
  }

  .composer-send :global(button) :global(svg),
  .reply-actions :global(.composer-action) :global(svg) {
    width: var(--composer-icon-size);
    height: var(--composer-icon-size);
  }

  .reply-actions :global(.resolve-toggle) {
    display: inline-grid;
    justify-content: start;
    width: auto;
    grid-template-columns: var(--composer-control-size) minmax(0, 0fr);
    transition:
      grid-template-columns 180ms cubic-bezier(0.23, 1, 0.32, 1) 100ms,
      background-color 150ms,
      color 150ms;
  }

  .reply-actions :global(.resolve-toggle[aria-pressed="true"]) {
    grid-template-columns: var(--composer-control-size) minmax(0, 1fr);
    transition-delay: 0ms;
  }

  .resolve-label {
    opacity: 0;
    transition: opacity 100ms;
  }

  :global(.resolve-toggle[aria-pressed="true"]) .resolve-label {
    opacity: 1;
    transition-delay: 80ms;
  }

  .composer-send :global(button) {
    position: relative;
    width: var(--composer-control-size);
    height: var(--composer-control-size);
  }

  .reply-actions :global(.composer-action)::before,
  .composer-send :global(button)::before {
    content: "";
    position: absolute;
    inset: calc(-1 * var(--composer-hit-outset));
  }

  @container (min-width: 28rem) {
    .secondary-actions {
      opacity: 1;
      visibility: visible;
      transition: none;
    }
    .reply-actions {
      --composer-icon-size: 1rem;
      --composer-hit-outset: 0px;
    }
    .composer-send :global(button) {
      width: 1.5rem;
      height: 1.5rem;
    }
    .composer-send {
      padding: 4px;
    }
    @media (pointer: coarse) {
      .composer-send :global(button)::before {
        inset: -10px;
      }
    }
  }

  @media (pointer: coarse) {
    .reply-actions {
      --composer-hit-outset: calc((2.75rem - var(--composer-control-size)) / 2);
      column-gap: calc(2 * var(--composer-hit-outset));
    }

    .composer-toolbar {
      column-gap: calc(2 * var(--composer-hit-outset));
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .secondary-actions {
      transition: none;
    }
    .reply-actions :global(.resolve-toggle) {
      transition-property: background-color, color;
      transition-delay: 0ms;
    }

    :global(.resolve-toggle[aria-pressed="true"]) .resolve-label {
      transition-delay: 0ms;
    }
  }
</style>
