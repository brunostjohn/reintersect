<script lang="ts">
  import { cn, Separator } from "@reintersect/ui";
  import { watch } from "runed";
  import TypersWrapper from "$lib/components/TypersWrapper.svelte";
  import CreateNewThreadReply from "$lib/components/teams/postView/CreateNewThreadReply.svelte";
  import { useThreadComposerState } from "$lib/components/teams/postView/threadComposerState.svelte";
  import { useTyping } from "$lib/hooks";

  interface Props {
    postId: string;
    rootReplyId: string | null;
    composerOpen: boolean;
    live?: boolean;
  }

  const { postId, rootReplyId, composerOpen, live = true }: Props = $props();

  const composer = useThreadComposerState();

  const threadScope = $derived(
    rootReplyId === null ? null : ({ kind: "reply", postId, commentId: rootReplyId } as const),
  );

  const typing = useTyping(() => (live ? threadScope : null));

  let composerRef: CreateNewThreadReply | null = $state.raw(null);

  watch(
    () => (rootReplyId === null || !live ? undefined : composer.focusSignal(rootReplyId)),
    (signal, previousSignal) => {
      if (signal === undefined || previousSignal === undefined) return;
      if (signal === previousSignal) return;

      composerRef?.focusedScrollIntoView();
    },
  );
</script>

{#if composerOpen}
  <Separator />
{/if}

<TypersWrapper
  typers={typing.activeTypers}
  containerClass={cn("px-2 pb-3 sm:px-4 sm:pb-4", composerOpen && "pt-3 sm:pt-4")}
  separatorAfter={composerOpen}
/>

{#if composerOpen && rootReplyId !== null}
  <CreateNewThreadReply
    class="pt-2"
    {postId}
    repliesToId={rootReplyId}
    {typing}
    bind:this={composerRef}
  />
{/if}
