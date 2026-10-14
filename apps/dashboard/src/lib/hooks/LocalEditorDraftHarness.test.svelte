<script lang="ts">
  import type { LocalEditorDraftScope } from "./useLocalEditorDraft.svelte";
  import { createTiptap, Tiptap } from "@reintersect/tiptap-svelte";
  import { useLocalEditorDraft } from "./useLocalEditorDraft.svelte";

  interface Props {
    scope: LocalEditorDraftScope;
    initialId: string;
    sync?: boolean;
  }

  const { scope, initialId, sync = true }: Props = $props();

  // svelte-ignore state_referenced_locally -- the harness switches this create-time seed explicitly
  let activeId = $state(initialId);
  let activeTarget = $state<string | null>(null);
  let internalChoice = $state<boolean>();
  const tiptap = createTiptap({ type: "title", disableDefaultExtensions: true });
  // svelte-ignore state_referenced_locally -- scope is create-time only, like the editor type
  useLocalEditorDraft({
    scope,
    id: () => activeId,
    teamId: () => "team1",
    sync: () => sync,
    controller: tiptap,
    targetReplyId: () => activeTarget,
    onRestoreTarget: (id) => {
      activeTarget = id;
    },
    internal: () => internalChoice,
    onRestoreInternal: (choice) => {
      internalChoice = choice;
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
  export const internal = () => internalChoice;
  export const chooseInternal = (choice: boolean | undefined) => {
    internalChoice = choice;
  };
</script>

<Tiptap controller={tiptap} disableLinkBubbleMenu />
