<script lang="ts">
  import type { Editor } from "@tiptap/core";
  import Quote from "@lucide/svelte/icons/quote";
  import MenuItemBase from "./MenuItemBase.svelte";

  interface BlockquoteProps {
    editor: Editor | null;
    pressed: boolean;
  }

  const { editor, pressed }: BlockquoteProps = $props();

  const onPressedChange = () => {
    editor?.chain().focus().toggleBlockquote().run();
  };
</script>

<MenuItemBase label="Blockquote" icon={Quote} shortcut="⇧B" {pressed} {onPressedChange} />
