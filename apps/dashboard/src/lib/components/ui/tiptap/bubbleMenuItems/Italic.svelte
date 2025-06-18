<script lang="ts">
  import { Italic } from "@reintersect/ui/icons";
  import type { Editor } from "@tiptap/core";
  import MenuItemBase from "./MenuItemBase.svelte";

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
