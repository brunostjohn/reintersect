<script lang="ts">
  import type { queries } from "@reintersect/backend/zero";
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { JSONContent } from "@tiptap/core";
  import { MaybeStaticContent } from "@reintersect/tiptap/svelte";
  import { DropdownContextMenu, Timestamp } from "@reintersect/ui";
  import { useAuthContext } from "$lib/components/AuthGuard.svelte";
  import EditCommentEditor from "$lib/components/teams/postView/EditCommentEditor.svelte";
  import ReplyActions from "$lib/components/teams/postView/ReplyActions.svelte";
  import ReplyDropdownContents from "$lib/components/teams/postView/ReplyDropdownContents.svelte";
  import ReplyReactionList from "$lib/components/teams/postView/ReplyReactionList.svelte";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";
  import EditedTimestamp from "$lib/components/ui/EditedTimestamp.svelte";
  import { useCommentReadObserver, useHover } from "$lib/hooks";
  import { commentEditKey, editDrafts } from "$lib/stores/editDrafts.svelte";

  interface Props {
    reply: NonNullable<QueryResultType<typeof queries.replies.replies>>[number]["replies"][number];
    onReplySelect?: () => void;
    openWriteThread?: boolean;
    teamSlug: string;
    parentComment: NonNullable<QueryResultType<typeof queries.replies.replies>>[number];
  }

  const {
    reply,
    onReplySelect = () => {},
    openWriteThread = false,
    teamSlug,
    parentComment,
  }: Props = $props();

  const hover = useHover();
  const commentReadObserver = useCommentReadObserver(() => ({
    subreply: reply,
  }));
  const auth = useAuthContext();
  let dropdownOpen = $state(false);
  let contextMenuOpen = $state(false);

  const editKey = $derived(commentEditKey(reply.id));
  const isEditing = $derived(editDrafts.has(editKey));
  const isOwnComment = $derived(reply.author?.user?.id === auth.userId);

  const handleEdit = () => {
    editDrafts.start(editKey, reply.content as JSONContent);
  };
</script>

<DropdownContextMenu.Root bind:dropdownOpen bind:contextMenuOpen exclusive>
  <DropdownContextMenu.Area>
    <div
      bind:this={commentReadObserver.target}
      class="flex flex-col gap-2 pb-4 pt-4"
      class:pb-2={((reply.reactions?.length > 0 && openWriteThread) || reply.reactions?.length === 0)}
      class:pb-3={!isEditing && reply.reactions?.length > 0 && !openWriteThread}
      class:!pb-2={isEditing}
      id={`reply-${reply.repliesToId}-subreply-${reply.id}`}
    >
      <div class="relative flex flex-col gap-2" {@attach hover.attachment}>
        <div class="relative flex items-start gap-1.5 px-4">
          <AvatarWrapper memberId={reply.authorId} class="mb-auto size-6" />
          <div class="flex min-w-0 flex-1 flex-col gap-2">
            <div class="flex w-full flex-row items-center gap-2">
              <div class="flex min-w-0 flex-col gap-1">
                <p class="mt-[0.1rem] text-sm font-medium leading-none">
                  {reply.author?.user?.firstName}
                  {reply.author?.user?.lastName}
                </p>
                {#if reply.author?.subtitle}
                  <p class="text-xs leading-none text-muted-foreground">{reply.author.subtitle}</p>
                {/if}
              </div>
              <Timestamp time={reply.createdAt} />
              {#if reply.editedAt}
                <EditedTimestamp editedAt={reply.editedAt} />
              {/if}
              {#if !commentReadObserver.hasSeenReply && reply.author?.user?.id !== auth.userId}
                <p
                  class="rounded-full bg-primary/10 px-1.5 py-0.5 text-[0.65rem] font-medium leading-none text-primary"
                >
                  New
                </p>
              {/if}
            </div>

            {#if isEditing}
              <EditCommentEditor class="mt-1" commentId={reply.id} {editKey} />
            {:else}
              <MaybeStaticContent
                content={reply.content as JSONContent}
                editable={false}
                config={{
                  autofocus: false,
                }}
                type="comments"
                class="mb-1 mt-1"
              />
            {/if}

            {#if !isEditing}
              <ReplyReactionList {reply} class="p-0" />
            {/if}

            {#if !isEditing}
              <ReplyActions
                {reply}
                hovering={hover.current}
                {dropdownOpen}
                onReplyClick={onReplySelect}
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
        </div>
      </div>
    </div>
  </DropdownContextMenu.Area>
  <ReplyDropdownContents
    {reply}
    isSubReply
    {onReplySelect}
    onEdit={handleEdit}
    {teamSlug}
    {parentComment}
  />
</DropdownContextMenu.Root>
