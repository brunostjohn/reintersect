<script lang="ts">
  import { Bold } from "@reintersect/ui/icons";
  import type { Tiptap } from "../ui";
  import StyleToggle from "./StyleToggle.svelte";
  import SendMessageButton from "./SendMessageButton.svelte";

  interface Props {
    editorRef: ReturnType<typeof Tiptap> | null;
  }

  const { editorRef }: Props = $props();
</script>

<div class="flex w-full flex-row items-center gap-2 p-1">
  <StyleToggle
    icon={Bold}
    key="B"
    {editorRef}
    getActive={(editor) => editor?.isActive("bold")}
    onEnable={({ editor }) => {
      editor.chain().focus().setBold().run();
    }}
    onDisable={({ editor }) => {
      editor.chain().focus().unsetBold().run();
    }}
  >
    Bold
  </StyleToggle>
  <SendMessageButton {editorRef} />
</div>
