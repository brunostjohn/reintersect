<script lang="ts">
  import { Strikethrough } from "@reintersect/ui/icons";
  import MenuItemBase from "./MenuItemBase.svelte";
  import type { Editor } from "@tiptap/core";

  interface Props {
    editor: Editor | null;
  }

  const { editor }: Props = $props();

  const pressed = $derived(editor?.isActive("strike") ?? false);

  const onPressedChange = () => {
    editor?.chain().focus().toggleStrike().run();
  };
</script>

<MenuItemBase label="Strike" icon={Strikethrough} shortcut="S" {pressed} {onPressedChange} />
