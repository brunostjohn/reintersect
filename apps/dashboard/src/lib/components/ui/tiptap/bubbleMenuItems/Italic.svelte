<script lang="ts">
  import { Italic } from "@reintersect/ui/icons";
  import MenuItemBase from "./MenuItemBase.svelte";
  import type { Editor } from "@tiptap/core";

  interface Props {
    editor: Editor | null;
  }

  const { editor }: Props = $props();

  const pressed = $derived(editor?.isActive("italic") ?? false);

  const onPressedChange = () => {
    editor?.chain().focus().toggleItalic().run();
  };
</script>

<MenuItemBase label="Italic" icon={Italic} shortcut="I" {pressed} {onPressedChange} />
