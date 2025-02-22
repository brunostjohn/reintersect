<script lang="ts">
  import type { Editor } from "@tiptap/core";
  import { Bold, Italic, Strike, Underline } from "./bubbleMenuItems";

  interface Props {
    editor: Editor | null;
  }

  const { editor }: Props = $props();
</script>

<div
  class="bg-primary-foreground text-primary border-card-foreground/15 rounded-xl border bg-opacity-100 p-2 backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75"
>
  <Bold {editor} />
  <Italic {editor} />
  <Strike {editor} />
  <Underline {editor} />
</div>
