<script lang="ts">
  import type { ComposerPersistence } from "./types";
  import { createTiptap, Tiptap } from "@reintersect/tiptap-svelte";
  import { usePostComposerSession } from "./usePostComposerSession.svelte";

  interface Props {
    autoFocus?: boolean;
    persistence: ComposerPersistence;
    finalizeClose: () => void;
  }

  const { autoFocus = true, persistence, finalizeClose }: Props = $props();

  const titleEditor = createTiptap({ type: "title", disableDefaultExtensions: true });
  const contentEditor = createTiptap({ type: "posts" });
  // svelte-ignore state_referenced_locally
  const composer = usePostComposerSession({
    autoFocus,
    title: titleEditor,
    content: contentEditor,
    persistence,
    selectedCircle: () => ({ id: "circle-id", slug: "circle-slug" }),
    similarSearchOutcome: () => ({ outcome: "not_run", queryCount: 0, resultCount: 0 }),
    focusCircleSelector: () => undefined,
    finalizeClose,
  });

  export const submit = () => composer.submit();
  export const titleIsFocused = () => titleEditor.isFocused;
</script>

<Tiptap controller={titleEditor} disableLinkBubbleMenu />
