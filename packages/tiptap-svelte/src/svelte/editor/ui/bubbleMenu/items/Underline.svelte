<script lang="ts">
  import type { Editor } from "@tiptap/core";
  import Underline from "@lucide/svelte/icons/underline";
  import { m } from "@reintersect/copy/messages";
  import MenuItemBase from "./MenuItemBase.svelte";

  interface Props {
    editor: Editor | null;
    pressed: boolean;
  }

  const { editor, pressed }: Props = $props();

  const onPressedChange = () => {
    editor?.chain().focus().toggleUnderline().run();
  };
</script>

<MenuItemBase
  label={m.editor_bubble_underline()}
  icon={Underline}
  shortcut="U"
  {pressed}
  {onPressedChange}
/>
