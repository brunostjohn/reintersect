<script lang="ts">
  import type { queries } from "@reintersect/backend/zero";
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { JSONContent } from "@tiptap/core";
  import { MaybeStaticContent } from "@reintersect/tiptap/svelte";
  import { cn, DropdownContextMenu, Separator, Timestamp } from "@reintersect/ui";
  import { onMount, tick } from "svelte";
  import { useAuthContext } from "$lib/components/AuthGuard.svelte";
  import CreateNewThreadReply from "$lib/components/teams/postView/CreateNewThreadReply.svelte";
  import EditCommentEditor from "$lib/components/teams/postView/EditCommentEditor.svelte";
  import ReplyActions from "$lib/components/teams/postView/ReplyActions.svelte";
  import ReplyDropdownContents from "$lib/components/teams/postView/ReplyDropdownContents.svelte";
  import ReplyReactionList from "$lib/components/teams/postView/ReplyReactionList.svelte";
  import ReplySubscriptionIndicator from "$lib/components/teams/postView/ReplySubscriptionIndicator.svelte";
  import Subreplies from "$lib/components/teams/postView/Subreplies.svelte";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";
  import EditedTimestamp from "$lib/components/ui/EditedTimestamp.svelte";
  import { useCommentReadObserver, useHover } from "$lib/hooks";
  import { commentEditKey, editDrafts } from "$lib/stores/editDrafts.svelte";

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

  const editKey = $derived(commentEditKey(reply.id));
  const isEditing = $derived(editDrafts.has(editKey));
  const isOwnComment = $derived(reply.author?.user?.id === auth.userId);

  const handleEdit = () => {
    editDrafts.start(editKey, reply.content as JSONContent);
  };
</script>

<div class="mx-auto w-full max-w-screen-xl px-8 py-2">
  <div
    class="mx-auto flex flex-col rounded-lg border bg-muted/50"
    id={`reply-${reply.id}`}
    bind:this={commentReadObserver.target}
  >
    <DropdownContextMenu.Root bind:dropdownOpen bind:contextMenuOpen exclusive>
      <DropdownContextMenu.Area class={cn("pt-4", isEditing ? "pb-2" : "pb-4")}>
        <div class="relative flex flex-col gap-2" {@attach hover.attachment}>
          <div class="relative flex items-center gap-1.5 px-4">
            <AvatarWrapper memberId={reply.authorId} class="size-6" />
            <p class="text-sm font-medium">
              {reply.author?.user?.firstName}
              {reply.author?.user?.lastName}
            </p>
            <Timestamp time={reply.createdAt} />
            {#if reply.editedAt}
              <EditedTimestamp editedAt={reply.editedAt} />
            {/if}
            <ReplySubscriptionIndicator commentId={reply.id} />
            {#if !commentReadObserver.hasSeenReply && reply.author?.user?.id !== auth.userId}
              <p class="text-xs text-muted-foreground">New</p>
            {/if}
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
            <EditCommentEditor class="mt-1 px-4" commentId={reply.id} {editKey} />
          {:else}
            <MaybeStaticContent
              content={reply.content as JSONContent}
              editable={false}
              config={{
                autofocus: false,
              }}
              type="comments"
              class="mb-1 mt-1 px-4"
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

      <CreateNewThreadReply class="pt-2" {reply} bind:this={replyEditorRef} />
    {/if}
  </div>
</div>
