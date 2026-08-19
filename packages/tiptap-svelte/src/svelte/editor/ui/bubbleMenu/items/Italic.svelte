<script lang="ts">
  import type { Editor } from "@tiptap/core";
  import Italic from "@lucide/svelte/icons/italic";
  import MenuItemBase from "./MenuItemBase.svelte";

  interface Props {
    editor: Editor | null;
    pressed: boolean;
  }

  const { editor, pressed }: Props = $props();

  const onPressedChange = () => {
    editor?.chain().focus().toggleItalic().run();
  };
</script>

<MenuItemBase label="Italic" icon={Italic} shortcut="I" {pressed} {onPressedChange} />
