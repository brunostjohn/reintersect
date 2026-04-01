<script lang="ts">
  import type { Editor } from "@tiptap/core";
  import Underline from "@lucide/svelte/icons/underline";
  import { useDebounce, watch } from "runed";
  import MenuItemBase from "$lib/components/tiptap/bubbleMenuItems/MenuItemBase.svelte";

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
        pressed = editor.isActive("underline");
      }, 100);

      updatePressedState();

      editor.on("selectionUpdate", updatePressedState);
      editor.on("transaction", updatePressedState);

      return () => {
        editor.off("selectionUpdate", updatePressedState);
        editor.off("transaction", updatePressedState);
      };
    },
  );
  const onPressedChange = () => {
    editor?.chain().focus().toggleUnderline().run();
  };
</script>

<MenuItemBase label="Underline" icon={Underline} shortcut="U" {pressed} {onPressedChange} />
