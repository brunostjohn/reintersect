<script lang="ts">
  import { createTiptap } from "@reintersect/tiptap-svelte";
  import { usePostDraftAutosave } from "./usePostDraftAutosave.svelte";

  interface Props {
    draftId: string;
  }

  const { draftId }: Props = $props();

  let teamId = $state<string | null>(null);

  const titleEditor = createTiptap({ type: "title", disableDefaultExtensions: true });
  const contentEditor = createTiptap({ type: "title", disableDefaultExtensions: true });

  const autosave = usePostDraftAutosave({
    // svelte-ignore state_referenced_locally
    draftId,
    title: titleEditor,
    content: contentEditor,
    teamId: () => teamId,
  });

  export const session = () => autosave;
  export const setTitle = (text: string) => {
    titleEditor.clear();
    if (text.length > 0) titleEditor.editor.commands.insertContent(text);
  };
  export const setContent = (text: string) => {
    contentEditor.clear();
    if (text.length > 0) contentEditor.editor.commands.insertContent(text);
  };
  export const setTeamId = (nextTeamId: string | null) => {
    teamId = nextTeamId;
  };
</script>
