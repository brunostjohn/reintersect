<script lang="ts">
  import type { Component } from "svelte";
  import type { EmojiPick } from "$lib/customEmoji";
  import type { KlipyGif } from "$lib/gifs/types";
  import Mic from "@lucide/svelte/icons/mic";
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

  interface CommandRun {
    label: string;
    problem: string | undefined;
    onRun: () => void;
  }

  interface Props {
    teamId: string | null;
    readyToSend: boolean;
    blockHint: boolean;
    onAttach: () => void;
    onPickEmoji: (pick: EmojiPick) => void;
    onPickGif: (gif: KlipyGif) => boolean;
    onSend: () => void;
    onRecord?: () => void;
    command?: CommandRun;
  }

  const {
    teamId,
    readyToSend,
    blockHint,
    onAttach,
    onPickEmoji,
    onPickGif,
    onSend,
    onRecord,
    command,
  }: Props = $props();

  const keepEditorFocus = (event: Event) => event.preventDefault();

  const run = (current: CommandRun) => {
    if (current.problem === undefined) current.onRun();
  };
</script>

{#snippet action(Icon: Component<{ class?: string }>, label: string, props: Record<string, unknown>)}
  <button type="button" {...props} class={COMPOSER_ACTION_CLASS} aria-label={label}>
    <Icon class="size-4" />
  </button>
{/snippet}

{#snippet runButton(current: CommandRun)}
  <Tooltip.Root delayDuration={current.problem === undefined ? 700 : 0}>
    <Tooltip.Trigger>
      {#snippet child({ props })}
        <button
          {...mergeProps(props, { onclick: () => run(current) })}
          type="button"
          aria-disabled={current.problem !== undefined}
          class="ml-auto inline-flex h-8 shrink-0 items-center rounded-full bg-brand-600 px-3.5 text-[13px] font-medium text-white transition-colors hover:bg-brand-700 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none aria-disabled:cursor-not-allowed aria-disabled:bg-brand-600/60 aria-disabled:text-white/80"
          data-command-run=""
        >
          {m.app_commands_run()}
        </button>
      {/snippet}
    </Tooltip.Trigger>
    <Tooltip.Content>
      {current.problem ?? m.app_commands_run_tooltip({ command: current.label })}
    </Tooltip.Content>
  </Tooltip.Root>
{/snippet}

<div class={COMPOSER_ACTIONS_ROW_CLASS}>
  {#if command}
    {@render runButton(command)}
  {:else}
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

    {#if onRecord}
      <Tooltip.Root delayDuration={800}>
        <Tooltip.Trigger>
          {#snippet child({ props })}
            {@render action(
              Mic,
              m.voice_memos_record(),
              mergeProps(props, { onclick: onRecord, onpointerdown: keepEditorFocus }),
            )}
          {/snippet}
        </Tooltip.Trigger>
        <Tooltip.Content>{m.voice_memos_record()}</Tooltip.Content>
      </Tooltip.Root>
    {/if}

    <SendMessageButton {readyToSend} onSendMessage={onSend} />
  {/if}
</div>
