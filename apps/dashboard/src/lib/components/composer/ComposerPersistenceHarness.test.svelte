<script lang="ts">
  import type { ResolvedComposerSource } from "./types";
  import { createTiptap, Tiptap } from "@reintersect/tiptap/svelte";
  import { createComposerPersistence, getComposerSeed } from "./composerPersistence.svelte";

  interface Props {
    source: ResolvedComposerSource;
  }

  const { source }: Props = $props();

  // svelte-ignore state_referenced_locally
  const seed = getComposerSeed(source);
  const titleEditor = createTiptap({
    type: "title",
    disableDefaultExtensions: true,
    ...(seed ? { content: seed.title } : {}),
  });
  const contentEditor = createTiptap({
    type: "posts",
    ...(seed ? { content: seed.content } : {}),
  });
  // svelte-ignore state_referenced_locally
  const persistence = createComposerPersistence({
    source,
    title: titleEditor,
    content: contentEditor,
  });

  export const session = () => persistence;
  export const titleText = () => titleEditor.editor.state.doc.textContent;
  export const setTitle = (text: string) => {
    titleEditor.clear();
    if (text) titleEditor.editor.commands.insertContent(text);
  };
  export const setTeamId = (teamId: string | null) => {
    persistence.teamId = teamId;
  };
  export const addUploadPlaceholder = () => {
    contentEditor.editor.commands.setFilePlaceholder({
      id: "upload-id",
      title: "upload.txt",
      type: "text/plain",
      size: 1,
    });
  };
</script>

<Tiptap controller={titleEditor} disableLinkBubbleMenu />
