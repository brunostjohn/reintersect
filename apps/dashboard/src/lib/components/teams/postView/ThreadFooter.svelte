<script lang="ts">
  import TypersWrapper from "$lib/components/TypersWrapper.svelte";
  import { useThreadComposerState } from "$lib/components/teams/postView/threadComposerState.svelte";
  import { useTyping } from "$lib/hooks";

  interface Props {
    postId: string;
    rootReplyId: string | null;
    live?: boolean;
  }

  const { postId, rootReplyId, live = true }: Props = $props();

  const composer = useThreadComposerState();

  const threadScope = $derived(
    rootReplyId === null ? null : ({ kind: "reply", postId, commentId: rootReplyId } as const),
  );
  const typing = useTyping(() =>
    live && composer.floatingTargetId !== rootReplyId ? threadScope : null,
  );
</script>

{#if composer.floatingTargetId !== rootReplyId}
  <TypersWrapper typers={typing.activeTypers} containerClass="px-2 pb-3 sm:px-4 sm:pb-4" />
{/if}
