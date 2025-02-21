<script lang="ts">
  import { onMount } from "svelte";
  import { Editor } from "@tiptap/core";
  import StarterKit from "@tiptap/starter-kit";
  import { cn } from "@reintersect/ui";

  interface Props {
    className?: string;
    autofocus?: boolean;
    editable?: boolean;
  }

  const { className, autofocus = true, editable = true }: Props = $props();

  let editor: Editor | null = null;
  let editorContainer: HTMLDivElement | null = null;

  onMount(() => {
    if (!editorContainer) return;

    editor = new Editor({
      element: editorContainer,
      extensions: [
        StarterKit.configure({
          heading: {
            levels: [1, 2, 3],
          },
        }),
      ],
      content: "<p>Hello World! 🌍️ </p>",
      autofocus,
      editable,
      onTransaction: () => {
        editor = editor;
      },
    });

    return () => {
      editor?.destroy();
    };
  });
</script>

<div bind:this={editorContainer} class={cn("w-full border-none focus:ring-0", className)}></div>

<style>
  :global(.ProseMirror-focused) {
    outline: none;
  }
</style>
