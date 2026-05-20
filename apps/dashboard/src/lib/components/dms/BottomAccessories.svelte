<script lang="ts">
  import type { TiptapHandle } from "@reintersect/tiptap/svelte";
  import Paperclip from "@lucide/svelte/icons/paperclip";
  import ActionTrigger from "$lib/components/dms/ActionTrigger.svelte";
  import SendMessageButton from "$lib/components/dms/SendMessageButton.svelte";

  interface Props {
    editorRef: TiptapHandle | null;

    readyToSend: boolean;
    onSendMessage: () => void;
  }

  const { editorRef, readyToSend, onSendMessage }: Props = $props();
</script>

<div class="flex w-full flex-row items-center gap-2 p-1">
  <div class="min-w-0 flex-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
    <div class="flex w-max items-center gap-2">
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
    </div>
  </div>

  <SendMessageButton {readyToSend} {onSendMessage} />
</div>
