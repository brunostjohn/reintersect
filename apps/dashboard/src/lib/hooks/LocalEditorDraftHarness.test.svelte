<script lang="ts">
  import type { LocalEditorDraftScope } from "./useLocalEditorDraft.svelte";
  import { createTiptap, Tiptap } from "@reintersect/tiptap-svelte";
  import { useLocalEditorDraft } from "./useLocalEditorDraft.svelte";

  interface Props {
    scope: LocalEditorDraftScope;
    initialId: string;
  }

  const { scope, initialId }: Props = $props();

  // svelte-ignore state_referenced_locally -- the harness switches this create-time seed explicitly
  let activeId = $state(initialId);
  let activeTarget = $state<string | null>(null);
  const tiptap = createTiptap({ type: "title", disableDefaultExtensions: true });
  // svelte-ignore state_referenced_locally -- scope is create-time only, like the editor type
  useLocalEditorDraft({
    scope,
    id: () => activeId,
    controller: tiptap,
    targetReplyId: () => activeTarget,
    onRestoreTarget: (id) => {
      activeTarget = id;
    },
  });

  export const switchId = (nextId: string) => {
    activeId = nextId;
  };
  export const insertText = (text: string) => {
    const { editor } = tiptap;
    editor.view.dispatch(editor.state.tr.insertText(text));
  };
  export const editorText = () => tiptap.editor.state.doc.textContent;
  export const clear = () => tiptap.clear();
  export const replyTarget = () => activeTarget;
  export const selectTarget = (id: string | null) => {
    activeTarget = id;
  };
</script>

<Tiptap controller={tiptap} disableLinkBubbleMenu />
