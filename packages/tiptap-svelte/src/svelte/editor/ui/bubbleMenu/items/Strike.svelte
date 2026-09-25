<script lang="ts">
  import type { Editor } from "@tiptap/core";
  import Strikethrough from "@lucide/svelte/icons/strikethrough";
  import { m } from "@reintersect/copy/messages";
  import MenuItemBase from "./MenuItemBase.svelte";

  interface Props {
    editor: Editor | null;
    pressed: boolean;
  }

  const { editor, pressed }: Props = $props();

  const onPressedChange = () => {
    editor?.chain().focus().toggleStrike().run();
  };
</script>

<MenuItemBase
  label={m.editor_bubble_strike()}
  icon={Strikethrough}
  shortcut="S"
  {pressed}
  {onPressedChange}
/>
