<script lang="ts">
  import type { TiptapController } from "@reintersect/tiptap-svelte";
  import type { EmojiPick } from "$lib/customEmoji";
  import Paperclip from "@lucide/svelte/icons/paperclip";
  import SmilePlus from "@lucide/svelte/icons/smile-plus";
  import { m } from "@reintersect/copy/messages";
  import ComposerEmojiPicker from "$lib/components/composer/ComposerEmojiPicker.svelte";
  import ActionTrigger from "$lib/components/dms/ActionTrigger.svelte";
  import SendMessageButton from "$lib/components/dms/SendMessageButton.svelte";
  import { insertPickedEmoji } from "$lib/customEmoji";
  import { insertPickedGif } from "$lib/gifs/insertPickedGif";

  interface Props {
    tiptap: TiptapController;

    readyToSend: boolean;
    onSendMessage: () => void;
  }

  const { tiptap, readyToSend, onSendMessage }: Props = $props();

  const handleEmojiSelect = (pick: EmojiPick) => insertPickedEmoji(tiptap.editor, pick);
</script>

<div class="flex w-full flex-row items-center gap-1 p-1">
  <div class="min-w-0 flex-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
    <div class="flex w-max items-center gap-1">
      <ActionTrigger
        {tiptap}
        action={(editor) => editor.commands.attachFile()}
        command={false}
        option
        key="A"
        icon={Paperclip}
        label={m.dms_composer_attach()}
      >
        {m.dms_composer_attach()}
      </ActionTrigger>
      <ComposerEmojiPicker
        onPick={handleEmojiSelect}
        onPickGif={(gif) => insertPickedGif(tiptap.editor, gif)}
      >
        {#snippet trigger(props)}
          <button
            type="button"
            {...props}
            class="inline-flex size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={m.common_actions_insert_emoji()}
          >
            <SmilePlus class="size-4" />
          </button>
        {/snippet}
      </ComposerEmojiPicker>
    </div>
  </div>

  <SendMessageButton {readyToSend} {onSendMessage} />
</div>
