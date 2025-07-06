<script lang="ts">
  import { Italic } from "lucide-svelte";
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
        pressed = editor.isActive("italic");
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
    editor?.chain().focus().toggleItalic().run();
  };
</script>

<MenuItemBase label="Italic" icon={Italic} shortcut="I" {pressed} {onPressedChange} />
