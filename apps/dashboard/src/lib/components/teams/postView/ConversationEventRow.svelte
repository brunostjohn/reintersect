<script lang="ts">
  import type { ConversationEvent } from "$lib/components/teams/postView/types";
  import { sortPathDepth, sortPathRootId } from "@reintersect/database/ulid";
  import { cn, Separator } from "@reintersect/ui";
  import { watch } from "runed";
  import TypersWrapper from "$lib/components/TypersWrapper.svelte";
  import CreateNewThreadReply from "$lib/components/teams/postView/CreateNewThreadReply.svelte";
  import Reply from "$lib/components/teams/postView/Reply.svelte";
  import Subreply from "$lib/components/teams/postView/Subreply.svelte";
  import { useThreadComposerState } from "$lib/components/teams/postView/threadComposerState.svelte";
  import { useTyping } from "$lib/hooks";

  interface Props {
    event: ConversationEvent;
    nextEvent?: ConversationEvent | undefined;
    teamSlug: string;
  }

  const { event, nextEvent, teamSlug }: Props = $props();

  const composer = useThreadComposerState();

  const depth = $derived(sortPathDepth(event.sortPath));
  const isBlockStart = $derived(depth === 0);
  const isBlockEnd = $derived(
    nextEvent === undefined ||
      sortPathRootId(nextEvent.sortPath) !== sortPathRootId(event.sortPath),
  );

  const rootReplyId = $derived.by(() => {
    if (!event.reply) return null;
    if (depth === 0) return event.reply.id;
    return event.reply.repliesToId ?? event.reply.id;
  });

  const composerOpen = $derived(rootReplyId !== null && composer.isOpen(rootReplyId));

  const typing = useTyping(() =>
    isBlockEnd && rootReplyId !== null
      ? { kind: "reply", postId: event.rootPostId, commentId: rootReplyId }
      : null,
  );

  let composerRef: CreateNewThreadReply | null = $state.raw(null);

  watch(
    () => (rootReplyId === null ? undefined : composer.focusSignal(rootReplyId)),
    (signal, previousSignal) => {
      if (signal === undefined || previousSignal === undefined) return;
      if (signal === previousSignal) return;

      composerRef?.focusedScrollIntoView();
    },
  );

  const handleThreadReplyClick = () => {
    if (rootReplyId === null) return;
    composer.open(rootReplyId);
  };
</script>

{#if event.reply}
  <div
    class={cn(
      "mx-auto w-full max-w-screen-xl px-2 sm:px-6 lg:px-8",
      isBlockStart && "pt-2",
      isBlockEnd && "pb-2",
    )}
  >
    <div
      class={cn(
        "mx-auto flex flex-col border-x bg-muted/50",
        isBlockStart && "rounded-t-lg border-t",
        isBlockEnd && "rounded-b-lg border-b",
      )}
    >
      {#if depth === 0}
        <Reply reply={event.reply} {teamSlug} />
      {:else}
        <Separator />
        <Subreply
          reply={event.reply}
          onReplySelect={handleThreadReplyClick}
          openWriteThread={composerOpen}
          {teamSlug}
        />
      {/if}

      {#if isBlockEnd}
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
            postId={event.rootPostId}
            repliesToId={rootReplyId}
            {typing}
            bind:this={composerRef}
          />
        {/if}
      {/if}
    </div>
  </div>
{/if}
