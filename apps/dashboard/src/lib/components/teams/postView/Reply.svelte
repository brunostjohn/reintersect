<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import type { JSONContent } from "@tiptap/core";
  import { MaybeStaticContent } from "@reintersect/tiptap/svelte";
  import { cn, DropdownContextMenu, Separator, Timestamp } from "@reintersect/ui";
  import { onMount } from "svelte";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import TypersWrapper from "$lib/components/TypersWrapper.svelte";
  import CreateNewThreadReply from "$lib/components/teams/postView/CreateNewThreadReply.svelte";
  import EditCommentEditor from "$lib/components/teams/postView/EditCommentEditor.svelte";
  import ReplyActions from "$lib/components/teams/postView/ReplyActions.svelte";
  import ReplyDropdownContents from "$lib/components/teams/postView/ReplyDropdownContents.svelte";
  import ReplyReactionList from "$lib/components/teams/postView/ReplyReactionList.svelte";
  import ReplySubscriptionIndicator from "$lib/components/teams/postView/ReplySubscriptionIndicator.svelte";
  import Subreplies from "$lib/components/teams/postView/Subreplies.svelte";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";
  import EditedTimestamp from "$lib/components/ui/EditedTimestamp.svelte";
  import { useCommentReadObserver, useHover, useTyping } from "$lib/hooks";
  import { shouldOpenRichContentContextMenu } from "$lib/richContentContextMenu";
  import { commentEditKey, editDrafts } from "$lib/stores/editDrafts.svelte";

  interface Props {
    reply: NonNullable<QueryResultType<typeof queries.replies.replies>>[number];
    teamSlug: string;
  }

  const { reply, teamSlug }: Props = $props();

  const hover = useHover();
  const auth = useAuthContext();
  const typing = useTyping(() => ({
    kind: "reply",
    postId: reply.postId,
    commentId: reply.id,
  }));
  let openWriteThread = $state(false);
  let replyEditorRef: CreateNewThreadReply | null = $state.raw(null);

  const commentReadObserver = useCommentReadObserver(() => ({
    reply,
  }));

  const handleReplyClick = () => {
    if (!openWriteThread) {
      openWriteThread = true;
      return;
    }

    replyEditorRef?.focusedScrollIntoView();
  };

  let dropdownOpen = $state(false);
  let contextMenuOpen = $state(false);

  const editKey = $derived(commentEditKey(reply.id));
  const isEditing = $derived(editDrafts.has(editKey));
  const isOwnComment = $derived(reply.author?.user?.id === auth.userId);

  const handleEdit = () => {
    editDrafts.start(editKey, reply.content as JSONContent);
  };
</script>

<div class="mx-auto w-full max-w-screen-xl px-2 py-2 sm:px-6 lg:px-8">
  <div
    class="mx-auto flex flex-col rounded-lg border bg-muted/50"
    id={`reply-${reply.id}`}
    bind:this={commentReadObserver.target}
  >
    <DropdownContextMenu.Root bind:dropdownOpen bind:contextMenuOpen exclusive>
      <DropdownContextMenu.Area
        disabled={isEditing}
        shouldOpen={shouldOpenRichContentContextMenu}
        class={cn("pt-3 sm:pt-4", isEditing ? "pb-2" : "pb-3 sm:pb-4")}
      >
        <div class="relative flex flex-col gap-2" {@attach hover.attachment}>
          <div class="relative flex items-center gap-1.5 px-3 sm:px-4">
            <AvatarWrapper memberId={reply.authorId} class="size-6" />
            <div class="flex min-w-0 flex-col gap-1">
              <div class="flex flex-wrap items-center gap-1.5">
                <p class="text-sm font-medium leading-none">
                  {reply.author?.user?.firstName}
                  {reply.author?.user?.lastName}
                </p>
                <Timestamp time={reply.createdAt} />
                {#if reply.editedAt}
                  <EditedTimestamp editedAt={reply.editedAt} />
                {/if}
                <ReplySubscriptionIndicator commentId={reply.id} />
                {#if !commentReadObserver.hasSeenReply && reply.author?.user?.id !== auth.userId}
                  <p
                    class="rounded-full bg-primary/10 px-1.5 py-0.5 text-[0.65rem] font-medium leading-none text-primary"
                  >
                    New
                  </p>
                {/if}
              </div>
            </div>
            {#if !isEditing}
              <ReplyActions
                {reply}
                hovering={hover.current}
                onReplyClick={handleReplyClick}
                {dropdownOpen}
                {isOwnComment}
                onEdit={handleEdit}
                onEmojiPickerOpenChange={(open) => {
                  if (open) {
                    contextMenuOpen = false;
                  }
                }}
              />
            {/if}
          </div>

          {#if isEditing}
            <EditCommentEditor class="mt-1 px-3 sm:px-4" commentId={reply.id} {editKey} />
          {:else}
            <MaybeStaticContent
              content={reply.content as JSONContent}
              editable={false}
              config={{
                autofocus: false,
              }}
              type="comments"
              class="mb-1 mt-1 px-3 sm:px-4"
            />
          {/if}
          {#if !isEditing}
            <ReplyReactionList {reply} />
          {/if}
        </div>
      </DropdownContextMenu.Area>
      <ReplyDropdownContents
        {reply}
        onReplySelect={handleReplyClick}
        onEdit={handleEdit}
        {teamSlug}
      />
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
    {/if}

    <TypersWrapper
      typers={typing.activeTypers}
      containerClass={cn(
        "px-2 pb-3 sm:px-4 sm:pb-4",
        openWriteThread && "pt-3 sm:pt-4",
      )}
      separatorAfter={openWriteThread}
    />

    {#if openWriteThread}
      <CreateNewThreadReply class="pt-2" {reply} {typing} bind:this={replyEditorRef} />
    {/if}
  </div>
</div>
