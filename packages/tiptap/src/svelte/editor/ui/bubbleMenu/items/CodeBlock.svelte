<script lang="ts">
  import type { Editor } from "@tiptap/core";
  import Code from "@lucide/svelte/icons/code";
  import MenuItemBase from "./MenuItemBase.svelte";

  interface CodeBlockProps {
    editor: Editor | null;
    pressed: boolean;
  }

  const { editor, pressed }: CodeBlockProps = $props();

  const onPressedChange = () => {
    editor?.chain().focus().toggleCodeBlock().run();
  };
</script>

<MenuItemBase label="Code block" icon={Code} {pressed} {onPressedChange} />
