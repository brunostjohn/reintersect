<script lang="ts">
  import { Paperclip } from "@reintersect/ui/icons";
  import type { Tiptap } from "@reintersect/ui";
  import SendMessageButton from "./SendMessageButton.svelte";
  import ActionTrigger from "./ActionTrigger.svelte";
  import TypersWrapper from "../TypersWrapper.svelte";

  interface Props {
    editorRef: ReturnType<typeof Tiptap> | null;
    typers: string[];
    readyToSend: boolean;
    onSendMessage: () => void;
  }

  const { editorRef, typers, readyToSend, onSendMessage }: Props = $props();
</script>

<div class="flex w-full flex-row items-center gap-2 p-1">
  <ActionTrigger
    {editorRef}
    action={(editor) => editor.commands.attachFile()}
    command={false}
    option
    key="A"
    icon={Paperclip}
  >
    Attach
  </ActionTrigger>
  <TypersWrapper {typers} />

  <SendMessageButton {readyToSend} {onSendMessage} />
</div>
