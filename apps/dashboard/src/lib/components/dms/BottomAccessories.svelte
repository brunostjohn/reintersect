<script lang="ts">
  import type { TiptapHandle } from "@reintersect/tiptap/svelte";
  import type { Emoji } from "@reintersect/ui/emojiPicker";
  import Paperclip from "@lucide/svelte/icons/paperclip";
  import SmilePlus from "@lucide/svelte/icons/smile-plus";
  import { Popover } from "@reintersect/ui";
  import { EmojiPicker } from "@reintersect/ui/emojiPicker";
  import ActionTrigger from "$lib/components/dms/ActionTrigger.svelte";
  import SendMessageButton from "$lib/components/dms/SendMessageButton.svelte";

  interface Props {
    editorRef: TiptapHandle | null;

    readyToSend: boolean;
    onSendMessage: () => void;
  }

  const { editorRef, readyToSend, onSendMessage }: Props = $props();

  let emojiPickerOpen = $state(false);

  const handleEmojiSelect = ({ skins: [{ native }] }: Emoji) => {
    const editor = editorRef?.get();
    if (!editor) return;

    editor.chain().focus().insertContent(native).run();
    emojiPickerOpen = false;
  };
</script>

<div class="flex w-full flex-row items-center gap-1 p-1">
  <div class="min-w-0 flex-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
    <div class="flex w-max items-center gap-1">
      <ActionTrigger
        {editorRef}
        action={(editor) => editor.commands.attachFile()}
        command={false}
        option
        key="A"
        icon={Paperclip}
        label="Attach"
      >
        Attach
      </ActionTrigger>
      <Popover.Root bind:open={emojiPickerOpen}>
        <Popover.Trigger>
          {#snippet child({ props })}
            <button
              type="button"
              {...props}
              class="inline-flex size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label="Insert emoji"
            >
              <SmilePlus class="size-4" />
            </button>
          {/snippet}
        </Popover.Trigger>
        <Popover.Content
          class="w-fit p-0 data-[state=closed]:hidden"
          onOpenAutoFocus={(e) => {
            e.preventDefault();
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
          }}
        >
          <EmojiPicker onSelect={handleEmojiSelect} />
        </Popover.Content>
      </Popover.Root>
    </div>
  </div>

  <SendMessageButton {readyToSend} {onSendMessage} />
</div>
