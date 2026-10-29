<script lang="ts">
  import type {
    StoryAwarenessProvider,
    StoryCollaborator,
    TiptapController,
  } from "@reintersect/tiptap-svelte";
  import type { Editor } from "@tiptap/core";
  import type { Doc } from "yjs";
  import { m } from "@reintersect/copy/messages";
  import { createTiptap, getStoryCollaboration, Tiptap } from "@reintersect/tiptap-svelte";
  import { onDestroy, untrack } from "svelte";

  interface Props {
    document: Doc;
    provider: StoryAwarenessProvider;
    user: StoryCollaborator;
    onready: (controller: TiptapController | null) => void;
    onEditor?: (editor: Editor) => () => void;
  }

  const { document, provider, user, onready, onEditor }: Props = $props();

  const controller = createTiptap({
    type: "story",
    editorLabel: m.stories_page_editor_label(),
    placeholder: m.editor_stories_body_placeholder(),
    extensions: untrack(() => getStoryCollaboration({ document, provider, user })),
  });

  onDestroy(untrack(() => onEditor?.(controller.editor)) ?? (() => undefined));

  $effect(() => {
    onready(controller);

    return () => onready(null);
  });
</script>

<Tiptap {controller} fuckYourPadding />
