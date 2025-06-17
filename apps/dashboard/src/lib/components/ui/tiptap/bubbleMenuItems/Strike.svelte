<script lang="ts">
  import { Strikethrough } from "@reintersect/ui/icons";
  import type { Editor } from "@tiptap/core";
  import MenuItemBase from "./MenuItemBase.svelte";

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
