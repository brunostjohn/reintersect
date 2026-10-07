<script lang="ts">
  import type { ConnectPeerIdentity } from "@reintersect/connect-svelte/connectIdentity";
  import type { ConnectComposerLock } from "$lib/components/connect/types";
  import type { EmojiPick } from "$lib/customEmoji";
  import type { KlipyGif } from "$lib/gifs/types";
  import Gavel from "@lucide/svelte/icons/gavel";
  import Paperclip from "@lucide/svelte/icons/paperclip";
  import SmilePlus from "@lucide/svelte/icons/smile-plus";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, mergeProps, Tooltip } from "@reintersect/ui";
  import ComposerEmojiPicker from "$lib/components/composer/ComposerEmojiPicker.svelte";
  import InternalReplyToggle from "$lib/components/connect/InternalReplyToggle.svelte";
  import ReplySendButton from "$lib/components/teams/postView/ReplySendButton.svelte";
  import { testIdProps } from "$lib/utils";

  interface Props {
    onSend: () => void;
    onAttachFile: () => void;
    onInsertGif?: (gif: KlipyGif) => boolean;
    onInsertEmoji: (pick: EmojiPick) => void;
    teamId?: string | null;
    readyToSend: boolean;
    sendsOnEnter: boolean;
    resolveOnSend?: boolean;
    canResolve?: boolean;
    resolveDisabled?: boolean;
    resolveLocked?: boolean;
    canMarkInternal?: boolean;
    internal?: boolean;
    internalLock?: ConnectComposerLock;
    agentAnswered?: boolean;
    counterpart?: ConnectPeerIdentity;
    expanded?: boolean;
    active?: boolean;
    class?: string;
  }

  let {
    onSend,
    onAttachFile,
    onInsertEmoji,
    onInsertGif,
    teamId = null,
    readyToSend,
    sendsOnEnter = false,
    resolveOnSend = $bindable(false),
    canResolve = false,
    resolveDisabled = false,
    resolveLocked = false,
    canMarkInternal = false,
    internal = $bindable(false),
    internalLock,
    agentAnswered = false,
    counterpart,
    expanded = true,
    active = $bindable(false),
    class: className,
  }: Props = $props();

  let emojiPickerOpen = $state(false);
  let secondaryActionsActive = $state(false);

  $effect(() => {
    active = emojiPickerOpen || secondaryActionsActive;
  });

  const resolveTooltip = $derived.by(() => {
    if (resolveLocked) return m.connect_composer_resolve_unavailable();
    if (resolveOnSend) return m.circles_reply_send_and_resolve();

    return m.circles_reply_resolve_with_this_reply();
  });

  const preserveEditorFocus = (event: MouseEvent) => {
    event.preventDefault();
  };

  const toggleResolve = () => {
    if (!resolveLocked) resolveOnSend = !resolveOnSend;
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
      <ComposerEmojiPicker
        bind:open={emojiPickerOpen}
        {teamId}
        onPick={onInsertEmoji}
        onPickGif={onInsertGif}
      >
        {#snippet trigger(props)}
          {@render emojiTrigger(props)}
        {/snippet}
      </ComposerEmojiPicker>
      {#if canResolve}
        <Tooltip.Root delayDuration={700}>
          <Tooltip.Trigger>
            {#snippet child({ props })}
              <Button
                {...mergeProps(props, {
                  onclick: toggleResolve,
                  onpointerdown: preserveEditorFocus,
                  onmousedown: preserveEditorFocus,
                })}
                {...testIdProps("replyAndResolveToggle")}
                variant="ghost"
                size="icon"
                disabled={resolveDisabled}
                aria-pressed={resolveOnSend}
                aria-disabled={resolveLocked}
                aria-label={m.circles_reply_resolve_with_reply()}
                class={cn(
                  "composer-action composer-choice relative h-6 w-auto gap-0 rounded-full p-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  resolveOnSend
                    ? "bg-muted text-brand-400 hover:bg-muted/70 hover:text-brand-400"
                    : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                  resolveLocked &&
                    "cursor-default opacity-50 hover:bg-transparent hover:text-muted-foreground",
                )}
              >
                <span class="grid h-full place-items-center"><Gavel /></span>
                <span class="composer-choice-label min-w-0 overflow-hidden" aria-hidden="true">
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
          <Tooltip.Portal>
            <Tooltip.Content collisionPadding={8}>
              <p>{resolveTooltip}</p>
            </Tooltip.Content>
          </Tooltip.Portal>
        </Tooltip.Root>
      {/if}
      {#if canMarkInternal}
        <InternalReplyToggle bind:internal lock={internalLock} {agentAnswered} {counterpart} />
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

  .reply-actions :global(.composer-choice) {
    display: inline-grid;
    justify-content: start;
    width: auto;
    grid-template-columns: var(--composer-control-size) minmax(0, 0fr);
    transition:
      grid-template-columns 180ms cubic-bezier(0.23, 1, 0.32, 1) 100ms,
      background-color 150ms,
      color 150ms,
      opacity 150ms;
  }

  .reply-actions :global(.composer-choice[aria-pressed="true"]),
  .secondary-actions:has(:global(.composer-choice[aria-pressed="true"]))
    :global(.composer-choice[aria-pressed="false"]) {
    transition-delay: 0ms;
  }

  .reply-actions :global(.composer-choice[aria-pressed="true"]) {
    grid-template-columns: var(--composer-control-size) minmax(0, 1fr);
  }

  .reply-actions :global(.composer-choice-label) {
    opacity: 0;
    transition: opacity 100ms;
  }

  .reply-actions :global(.composer-choice[aria-pressed="true"] .composer-choice-label) {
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
    .reply-actions :global(.composer-choice) {
      transition-property: background-color, color, opacity;
      transition-delay: 0ms;
    }

    .reply-actions :global(.composer-choice[aria-pressed="true"] .composer-choice-label) {
      transition-delay: 0ms;
    }
  }
</style>
