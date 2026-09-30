<script lang="ts">
  import type { Editor, JSONContent } from "@tiptap/core";
  import { cn } from "@reintersect/ui";
  import { untrack } from "svelte";
  import { createTiptap } from "#svelte/editor/createTiptap.svelte.ts";
  import Tiptap from "#svelte/editor/Tiptap.svelte";

  interface Props {
    content: JSONContent;
    type?: "posts" | "comments";
    width?: number;
    prepare?: (editor: Editor) => unknown;
  }

  const { content, type = "posts", width = 640, prepare }: Props = $props();

  const tiptap = createTiptap({ type: untrack(() => type), content: untrack(() => content) });

  $effect(() => {
    if (!tiptap.isAttached) return;

    untrack(() => prepare?.(tiptap.editor));
  });
</script>

<div class="bg-background p-6 pt-16 text-foreground">
  <div
    style:width="{width}px"
    class={cn(
      "max-w-full rounded-xl border bg-background p-4",
      type === "comments" && "text-sm",
    )}
  >
    <Tiptap controller={tiptap} disableDragHandle compactProse={type === "comments"} />
  </div>
</div>
