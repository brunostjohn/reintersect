<script lang="ts">
  import type { Editor } from "@tiptap/core";
  import RemoveFormatting from "@lucide/svelte/icons/remove-formatting";
  import MenuItemBase from "./MenuItemBase.svelte";

  interface ClearFormattingProps {
    editor: Editor | null;
  }

  const { editor }: ClearFormattingProps = $props();

  const onclick = () => {
    editor?.chain().focus().unsetAllMarks().clearNodes().run();
  };
</script>

<MenuItemBase label="Clear formatting" icon={RemoveFormatting} {onclick} />
