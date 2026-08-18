<script lang="ts">
  import { createTiptap, Tiptap } from "@reintersect/tiptap/svelte";
  import { useLocalPostComposition } from "./useLocalPostComposition.svelte";

  const titleEditor = createTiptap({ type: "title", disableDefaultExtensions: true });
  const contentEditor = createTiptap({ type: "title", disableDefaultExtensions: true });
  const composition = useLocalPostComposition({ title: titleEditor, content: contentEditor });

  export const insertTitle = (text: string) => {
    const { editor } = titleEditor;
    editor.view.dispatch(editor.state.tr.insertText(text));
  };
  export const insertContent = (text: string) => {
    const { editor } = contentEditor;
    editor.view.dispatch(editor.state.tr.insertText(text));
  };
  export const titleText = () => titleEditor.editor.state.doc.textContent;
  export const contentText = () => contentEditor.editor.state.doc.textContent;
  export const compositionId = () => composition.id;
  export const teamId = () => composition.teamId;
  export const setTeamId = (nextTeamId: string | null) => {
    composition.teamId = nextTeamId;
  };
  export const reset = () => composition.reset();
</script>

<Tiptap controller={titleEditor} disableLinkBubbleMenu />
<Tiptap controller={contentEditor} disableLinkBubbleMenu />
