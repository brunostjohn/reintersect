<script lang="ts">
  import type { queries } from "@reintersect/backend/zero";
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { JSONContent } from "@tiptap/core";
  import { Avatar, DropdownContextMenu, Separator, Timestamp } from "@reintersect/ui";
  import { MaybeStaticContent, Tiptap } from "@reintersect/ui/tiptap";
  import { onMount, tick } from "svelte";
  import { useAuthContext } from "$lib/components/AuthGuard.svelte";
  import CreateNewThreadReply from "$lib/components/teams/postView/CreateNewThreadReply.svelte";
  import ReplyActions from "$lib/components/teams/postView/ReplyActions.svelte";
  import ReplyDropdownContents from "$lib/components/teams/postView/ReplyDropdownContents.svelte";
  import ReplyReactionList from "$lib/components/teams/postView/ReplyReactionList.svelte";
  import ReplySubscriptionIndicator from "$lib/components/teams/postView/ReplySubscriptionIndicator.svelte";
  import Subreplies from "$lib/components/teams/postView/Subreplies.svelte";
  import { useCommentReadObserver, useHover } from "$lib/hooks";
  import { wrapApollo } from "$lib/utils";

  interface Props {
    reply: NonNullable<QueryResultType<typeof queries.replies.replies>>[number];
    teamSlug: string;
  }

  const { reply, teamSlug }: Props = $props();

  const hover = useHover();
  const auth = useAuthContext();
  let openWriteThread = $state(false);
  let replyEditorRef: CreateNewThreadReply | null = $state.raw(null);

  const commentReadObserver = useCommentReadObserver(() => ({
    reply,
  }));

  const handleReplyClick = async () => {
    if (!openWriteThread) {
      openWriteThread = true;

      // doing this because the editor needs a moment for its state updates
      await tick();
      await tick();
      await tick();
      await tick();
    }

    replyEditorRef?.focusEditor();
  };

  let dropdownOpen = $state(false);
  let contextMenuOpen = $state(false);
</script>

<div class="mx-auto w-full max-w-screen-xl px-8 py-2">
  <div
    class="mx-auto flex flex-col rounded-lg border bg-muted/50"
    id={`reply-${reply.id}`}
    bind:this={commentReadObserver.target}
  >
    <DropdownContextMenu.Root bind:dropdownOpen bind:contextMenuOpen exclusive>
      <DropdownContextMenu.Area class="pb-4 pt-4">
        <div class="relative flex flex-col gap-2" {@attach hover.attachment}>
          <div class="relative flex items-center gap-1.5 px-4">
            <Avatar.Root class="size-6">
              <Avatar.Image src={wrapApollo(reply.author?.user?.image)} />
              <Avatar.Fallback class="text-[0.6rem]">
                {reply.author?.user?.firstName?.[0]}{reply.author?.user?.lastName?.[0]}
              </Avatar.Fallback>
            </Avatar.Root>
            <p class="text-sm font-medium">
              {reply.author?.user?.firstName}
              {reply.author?.user?.lastName}
            </p>
            <Timestamp time={reply.createdAt} />
            <ReplySubscriptionIndicator commentId={reply.id} />
            {#if !commentReadObserver.hasSeenReply && reply.author?.user?.id !== auth.userId}
              <p class="text-xs text-muted-foreground">New</p>
            {/if}
            <ReplyActions
              {reply}
              hovering={hover.current}
              onReplyClick={handleReplyClick}
              {dropdownOpen}
              onEmojiPickerOpenChange={(open) => {
                if (open) {
                  contextMenuOpen = false;
                }
              }}
            />
          </div>

          <MaybeStaticContent
            content={reply.content as JSONContent}
            editable={false}
            config={{
              autofocus: false,
            }}
            type="comments"
            class="mb-1 mt-1 px-4"
          />
          <ReplyReactionList {reply} />
        </div>
      </DropdownContextMenu.Area>
      <ReplyDropdownContents {reply} onReplySelect={handleReplyClick} {teamSlug} />
    </DropdownContextMenu.Root>

    {#if reply.replies?.length > 0}
      <Subreplies
        replies={reply.replies}
        handleReplySelect={handleReplyClick}
        {openWriteThread}
        {teamSlug}
        parentComment={reply}
      />
    {/if}

    {#if openWriteThread}
      <Separator />

      <CreateNewThreadReply class="pt-2" {reply} bind:this={replyEditorRef} />
    {/if}
  </div>
</div>
