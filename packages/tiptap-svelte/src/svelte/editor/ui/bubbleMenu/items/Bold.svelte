<script lang="ts">
  import type { Editor } from "@tiptap/core";
  import Bold from "@lucide/svelte/icons/bold";
  import { m } from "@reintersect/copy/messages";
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

<MenuItemBase label={m.editor_bubble_bold()} icon={Bold} shortcut="B" {pressed} {onPressedChange} />
