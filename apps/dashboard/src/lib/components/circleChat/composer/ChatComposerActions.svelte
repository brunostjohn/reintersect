<script lang="ts">
  import type { Component } from "svelte";
  import type { EmojiPick } from "$lib/customEmoji";
  import type { KlipyGif } from "$lib/gifs/types";
  import Paperclip from "@lucide/svelte/icons/paperclip";
  import SmilePlus from "@lucide/svelte/icons/smile-plus";
  import { m } from "@reintersect/copy/messages";
  import { mergeProps, Tooltip } from "@reintersect/ui";
  import ComposerEmojiPicker from "$lib/components/composer/ComposerEmojiPicker.svelte";
  import SendMessageButton from "$lib/components/dms/SendMessageButton.svelte";
  import { Gif } from "$lib/components/icons";
  import { cmdOrCtrl } from "$lib/hooks";
  import ChatGifPicker from "./ChatGifPicker.svelte";
  import {
    COMPOSER_ACTION_CLASS,
    COMPOSER_ACTIONS_GROUP_CLASS,
    COMPOSER_ACTIONS_ROW_CLASS,
    COMPOSER_HINT_CLASS,
  } from "./composerSurface";

  interface Props {
    teamId: string | null;
    readyToSend: boolean;
    blockHint: boolean;
    onAttach: () => void;
    onPickEmoji: (pick: EmojiPick) => void;
    onPickGif: (gif: KlipyGif) => boolean;
    onSend: () => void;
  }

  const { teamId, readyToSend, blockHint, onAttach, onPickEmoji, onPickGif, onSend }: Props =
    $props();

  const keepEditorFocus = (event: Event) => event.preventDefault();
</script>

{#snippet action(Icon: Component<{ class?: string }>, label: string, props: Record<string, unknown>)}
  <button type="button" {...props} class={COMPOSER_ACTION_CLASS} aria-label={label}>
    <Icon class="size-4" />
  </button>
{/snippet}

<div class={COMPOSER_ACTIONS_ROW_CLASS}>
  <div class={COMPOSER_ACTIONS_GROUP_CLASS}>
    <Tooltip.Root delayDuration={800}>
      <Tooltip.Trigger>
        {#snippet child({ props })}
          {@render action(
            Paperclip,
            m.circle_chat_composer_attach(),
            mergeProps(props, { onclick: onAttach, onpointerdown: keepEditorFocus }),
          )}
        {/snippet}
      </Tooltip.Trigger>
      <Tooltip.Content>{m.circle_chat_composer_attach()}</Tooltip.Content>
    </Tooltip.Root>
    <ComposerEmojiPicker onPick={onPickEmoji} {teamId}>
      {#snippet trigger(props)}
        {@render action(SmilePlus, m.common_actions_insert_emoji(), props)}
      {/snippet}
    </ComposerEmojiPicker>
    <ChatGifPicker onPick={onPickGif}>
      {#snippet trigger(props)}
        {@render action(Gif, m.circle_chat_composer_gif(), props)}
      {/snippet}
    </ChatGifPicker>
  </div>

  <p class={COMPOSER_HINT_CLASS} aria-live="polite">
    {#if blockHint}
      {m.circle_chat_composer_block_send_hint({ modifier: cmdOrCtrl })}
    {/if}
  </p>

  <SendMessageButton {readyToSend} onSendMessage={onSend} />
</div>
