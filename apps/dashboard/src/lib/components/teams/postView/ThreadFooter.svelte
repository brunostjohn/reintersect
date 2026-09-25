<script lang="ts">
  import type { RowKey } from "$lib/components/zero";
  import TypersWrapper from "$lib/components/TypersWrapper.svelte";
  import { useThreadComposerState } from "$lib/components/teams/postView/threadComposerState.svelte";
  import { useTyping } from "$lib/hooks";

  const SPACER_FALLBACK_HEIGHT = 96;

  interface Props {
    postId: string;
    rootReplyId: string | null;
    composerOpen: boolean;
    anchorKey?: RowKey;
    live?: boolean;
  }

  const { postId, rootReplyId, composerOpen, anchorKey, live = true }: Props = $props();

  const composer = useThreadComposerState();

  const threadScope = $derived(
    rootReplyId === null ? null : ({ kind: "reply", postId, commentId: rootReplyId } as const),
  );
  const typing = useTyping(() => (live && !composerOpen ? threadScope : null));

  const slotAttachment = (element: HTMLElement) => {
    if (rootReplyId === null || anchorKey === undefined) return;

    return composer.registerSlot(rootReplyId, { element, rowKey: anchorKey });
  };
</script>

{#if composerOpen && rootReplyId !== null}
  <div
    data-thread-composer-slot=""
    style:height="{composer.overlayHeightOf(rootReplyId) ?? SPACER_FALLBACK_HEIGHT}px"
    {@attach slotAttachment}
  ></div>
{:else if composer.floatingTargetId !== rootReplyId}
  <TypersWrapper typers={typing.activeTypers} containerClass="px-2 pb-3 sm:px-4 sm:pb-4" />
{/if}
