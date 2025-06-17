<script lang="ts">
  import { Underline } from "@reintersect/ui/icons";
  import type { Editor } from "@tiptap/core";
  import MenuItemBase from "./MenuItemBase.svelte";

  interface Props {
    editor: Editor | null;
  }

  const { editor }: Props = $props();

  const pressed = $derived(editor?.isActive("underline") ?? false);

  const onPressedChange = () => {
    editor?.chain().focus().toggleUnderline().run();
  };
</script>

<MenuItemBase label="Underline" icon={Underline} shortcut="U" {pressed} {onPressedChange} />
