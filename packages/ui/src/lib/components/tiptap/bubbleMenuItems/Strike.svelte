<script lang="ts">
  import { Strikethrough } from "lucide-svelte";
  import type { Editor } from "@tiptap/core";
  import MenuItemBase from "./MenuItemBase.svelte";
  import { useDebounce, watch } from "runed";

  interface Props {
    editor: Editor | null;
  }

  const { editor }: Props = $props();

  let pressed = $state(false);

  watch(
    () => editor,
    () => {
      if (!editor) return;

      const updatePressedState = useDebounce(() => {
        pressed = editor.isActive("strike");
      }, 100);

      updatePressedState();

      editor.on("selectionUpdate", updatePressedState);
      editor.on("transaction", updatePressedState);

      return () => {
        editor.off("selectionUpdate", updatePressedState);
        editor.off("transaction", updatePressedState);
      };
    }
  );

  const onPressedChange = () => {
    editor?.chain().focus().toggleStrike().run();
  };
</script>

<MenuItemBase label="Strike" icon={Strikethrough} shortcut="S" {pressed} {onPressedChange} />
