<script lang="ts">
  import type { Editor } from "@tiptap/core";
  import Underline from "@lucide/svelte/icons/underline";
  import MenuItemBase from "./MenuItemBase.svelte";

  interface Props {
    editor: Editor | null;
    pressed: boolean;
  }

  const { editor, pressed }: Props = $props();

  const onPressedChange = () => {
    editor?.chain().focus().toggleUnderline().run();
  };
</script>

<MenuItemBase label="Underline" icon={Underline} shortcut="U" {pressed} {onPressedChange} />
