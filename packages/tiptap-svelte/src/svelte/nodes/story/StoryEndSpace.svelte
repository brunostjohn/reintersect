<script lang="ts">
  import type { Editor, JSONContent } from "@tiptap/core";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { openStageEnd, storyEndOf } from "#svelte/editor/editorExtensions/story/storyOffstage.ts";
  import { editorDerived } from "#svelte/editorState/editorDerived.svelte.ts";
  import { storyContentEnd } from "./storyStage.ts";

  interface Props {
    content: JSONContent;
    editor: Editor | null;
  }

  const { content, editor }: Props = $props();

  const live = editorDerived({
    editor: () => editor,
    selector: (current) => ({ editable: current.isEditable, ...storyEndOf(current.state) }),
  });

  const end = $derived(live.current ?? { editable: false, ...storyContentEnd(content) });
  const hinted = $derived(!(end.written || end.trailingEmpty));

  const onmousedown = (event: MouseEvent) => {
    if (event.button !== 0 || editor === null || !editor.isEditable) return;

    event.preventDefault();
    openStageEnd(editor.view);
  };
</script>

<div
  class={cn(end.written ? "h-6" : "pb-20", end.editable && "cursor-text")}
  role="presentation"
  aria-hidden="true"
  data-story-end={end.written ? "written" : "empty"}
  data-rei-copy-ignore
  {onmousedown}
>
  {#if hinted}
    <p class="select-none leading-[1.65] text-muted-foreground">
      {m.editor_stories_body_placeholder()}
    </p>
  {/if}
</div>
