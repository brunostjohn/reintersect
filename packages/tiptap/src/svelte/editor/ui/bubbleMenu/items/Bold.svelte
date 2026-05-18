<script lang="ts">
  import type { Editor } from "@tiptap/core";
  import Bold from "@lucide/svelte/icons/bold";
  import MenuItemBase from "./MenuItemBase.svelte";

  interface Props {
    editor: Editor | null;
    pressed: boolean;
  }

  const { editor, pressed }: Props = $props();

  const onPressedChange = () => {
    editor?.chain().focus().toggleBold().run();
  };
</script>

<MenuItemBase label="Bold" icon={Bold} shortcut="B" {pressed} {onPressedChange} />
