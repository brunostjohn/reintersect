<script lang="ts">
  import type { Editor } from "@tiptap/core";
  import { Bold, Italic, Strike, Underline } from "./bubbleMenuItems";

  interface Props {
    editor: Editor | null;
  }

  const { editor }: Props = $props();
</script>

<div
  class="hidden rounded-xl border border-card-foreground/15 bg-primary-foreground bg-opacity-100 p-2 text-primary backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75"
>
  <Bold {editor} />
  <Italic {editor} />
  <Strike {editor} />
  <Underline {editor} />
</div>
