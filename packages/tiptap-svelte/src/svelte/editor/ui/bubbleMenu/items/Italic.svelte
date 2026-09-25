<script lang="ts">
  import type { Editor } from "@tiptap/core";
  import Italic from "@lucide/svelte/icons/italic";
  import { m } from "@reintersect/copy/messages";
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

<MenuItemBase
  label={m.editor_bubble_italic()}
  icon={Italic}
  shortcut="I"
  {pressed}
  {onPressedChange}
/>
