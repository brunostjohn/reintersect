<script lang="ts">
  import type { Tiptap } from "@reintersect/ui/tiptap";
  import Paperclip from "@lucide/svelte/icons/paperclip";
  import ActionTrigger from "$lib/components/dms/ActionTrigger.svelte";
  import SendMessageButton from "$lib/components/dms/SendMessageButton.svelte";

  interface Props {
    editorRef: ReturnType<typeof Tiptap> | null;

    readyToSend: boolean;
    onSendMessage: () => void;
  }

  const { editorRef, readyToSend, onSendMessage }: Props = $props();
</script>

<div class="flex w-full flex-row items-center gap-2 p-1">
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

  <SendMessageButton {readyToSend} {onSendMessage} />
</div>
