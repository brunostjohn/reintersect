<script lang="ts">
  import type { Editor } from "@tiptap/core";
  import CodeXml from "@lucide/svelte/icons/code-xml";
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

<MenuItemBase label="Inline code" icon={CodeXml} shortcut="E" {pressed} {onPressedChange} />
