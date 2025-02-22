<script lang="ts">
  import { Bold } from "@reintersect/ui/icons";
  import MenuItemBase from "./MenuItemBase.svelte";
  import type { Editor } from "@tiptap/core";

  interface Props {
    editor: Editor | null;
  }

  const { editor }: Props = $props();

  const pressed = $derived(editor?.isActive("bold") ?? false);

  const onPressedChange = () => {
    editor?.chain().focus().toggleBold().run();
  };
</script>

<MenuItemBase label="Bold" icon={Bold} shortcut="B" {pressed} {onPressedChange} />
