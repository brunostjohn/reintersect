<script lang="ts">
  import type { Editor } from "@tiptap/core";
  import CodeXml from "@lucide/svelte/icons/code-xml";
  import { m } from "@reintersect/copy/messages";
  import MenuItemBase from "./MenuItemBase.svelte";

  interface InlineCodeProps {
    editor: Editor | null;
    pressed: boolean;
  }

  const { editor, pressed }: InlineCodeProps = $props();

  const onPressedChange = () => {
    editor?.chain().focus().toggleCode().run();
  };
</script>

<MenuItemBase
  label={m.editor_bubble_inline_code()}
  icon={CodeXml}
  shortcut="E"
  {pressed}
  {onPressedChange}
/>
