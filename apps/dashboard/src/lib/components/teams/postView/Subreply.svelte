<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { ConversationEventReply } from "$lib/components/teams/postView/types";
  import { m } from "@reintersect/copy/messages";
  import {
    MaybeStaticContent,
    READ_ONLY_RICH_TEXT_CONFIG,
    setRichContentInteractive,
    setVideoMomentActions,
  } from "@reintersect/tiptap-svelte";
  import { Badge, DropdownContextMenu, Timestamp } from "@reintersect/ui";
  import { SUBREPLY_IMAGE_COLUMN } from "$lib/attachments/imageSources";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { ActorAvatar, ActorChip, IdentityName } from "$lib/components/identity";
  import DeleteReplyDialog from "$lib/components/teams/postView/DeleteReplyDialog.svelte";
  import EditCommentEditor from "$lib/components/teams/postView/EditCommentEditor.svelte";
  import { newReplyIndicatorExit } from "$lib/components/teams/postView/newReplyIndicator.svelte";
  import { provideReplyReferenceHost } from "$lib/components/teams/postView/postReferenceHost.svelte";
  import { usePostVideoMoments } from "$lib/components/teams/postView/postVideoMoments.svelte";
  import ReplyActions from "$lib/components/teams/postView/ReplyActions.svelte";
  import ReplyDropdownContents from "$lib/components/teams/postView/ReplyDropdownContents.svelte";
  import ReplyReactionList from "$lib/components/teams/postView/ReplyReactionList.svelte";
  import { replyPermissions } from "$lib/components/teams/postView/replyPermissions";
  import ReplyTextReactions from "$lib/components/textReactions/ReplyTextReactions.svelte";
  import TextReactionMarkers from "$lib/components/textReactions/TextReactionMarkers.svelte";
  import { useReplyTextReactions } from "$lib/components/textReactions/useReplyTextReactions.svelte";
  import EditedTimestamp from "$lib/components/ui/EditedTimestamp.svelte";
  import { useCommentReadObserver, useHover, useRowInteractive } from "$lib/hooks";
  import { actorIdentity, isOwnedBy } from "$lib/identity/actorIdentity";
  import { shouldOpenRichContentContextMenu } from "$lib/richContentContextMenu";
  import { commentEditKey, editDrafts } from "$lib/stores/editDrafts.svelte";

  interface Props {
    reply: ConversationEventReply;
    onReplySelect: () => void;
    teamId: string;
    teamSlug: string;
    onDeleted: () => void;
  }

  const { reply, onReplySelect, teamId, teamSlug, onDeleted }: Props = $props();

  const auth = useAuthContext();
  provideReplyReferenceHost(() => reply.id);
  let rowElement = $state<HTMLElement | null>(null);
  const interactive = useRowInteractive(() => rowElement);
  const hover = useHover(() => interactive.ready);
  setRichContentInteractive(() => interactive.ready);

  const videoMoments = usePostVideoMoments();
  if (videoMoments) {
    setVideoMomentActions(
      videoMoments.actionsFor({
        kind: "thread",
        get rootReplyId() {
          return reply.repliesToId ?? reply.id;
        },
      }),
    );
  }

  const seen = useCommentReadObserver(
    () => reply,
    () => interactive.ready,
  );

  const textReactions = useReplyTextReactions(() => reply);

  let dropdownOpen = $state(false);
  let contextMenuOpen = $state(false);
  let deleteDialogOpen = $state(false);

  const editKey = $derived(commentEditKey(reply.id));
  const isEditing = $derived(editDrafts.has(editKey));
  const isOwnComment = $derived(isOwnedBy(reply.authorId, auth.memberId));
  const canEdit = $derived(
    replyPermissions({ reply, memberId: auth.memberId, isCircleAdmin: false }).canEdit,
  );
  const author = $derived(actorIdentity(reply.author, { fallbackId: reply.authorId, teamSlug }));

  const handleEdit = () => {
    editDrafts.start(editKey, reply.content as JSONContent);
  };
</script>

{#if deleteDialogOpen}
  <DeleteReplyDialog bind:open={deleteDialogOpen} {reply} {onDeleted} />
{/if}

<DropdownContextMenu.Root bind:dropdownOpen bind:contextMenuOpen exclusive>
  <DropdownContextMenu.Area disabled={isEditing} shouldOpen={shouldOpenRichContentContextMenu}>
    <div
      bind:this={rowElement}
      {@attach seen.attachment}
      class="flex flex-col gap-2 pb-3 pt-3 sm:pb-4 sm:pt-4 [@container_reply_(max-width:479px)]:pb-2.5 [@container_reply_(max-width:479px)]:pt-2.5"
      class:pb-2={reply.reactions?.length === 0}
      class:pb-3={!isEditing && reply.reactions?.length > 0}
      class:!pb-2={isEditing}
      id={`reply-${reply.repliesToId}-subreply-${reply.id}`}
    >
      <div class="relative flex flex-col gap-2" {@attach hover.attachment}>
        <div class="relative flex px-4 [@container_reply_(max-width:479px)]:px-3">
          <div
            class="flex min-w-0 flex-1 flex-col gap-2 [@container_reply_(max-width:479px)]:gap-1.5"
          >
            <div class="flex w-full flex-row items-center gap-2">
              <ActorAvatar identity={author} sizes="24px" class="size-6" />
              <div class="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                <p
                  class="break-words text-sm font-medium leading-none [@container_reply_(max-width:479px)]:text-[13px]"
                >
                  <IdentityName name={author.name} />
                </p>
                <ActorChip identity={author} />
                <Timestamp
                  time={reply.createdAt}
                  live={interactive.ready}
                  class="[@container_reply_(max-width:479px)]:text-xs"
                />
                {#if reply.editedAt}
                  <EditedTimestamp editedAt={reply.editedAt} live={interactive.ready} />
                {/if}
                {#if seen.loaded && !seen.seen && !isOwnComment}
                  <span out:newReplyIndicatorExit class="will-change-opacity">
                    <Badge
                      variant="secondary"
                      class="select-none bg-primary/10 px-1.5 py-0.5 text-[0.65rem] font-medium leading-none text-primary"
                    >
                      {m.common_labels_new_badge()}
                    </Badge>
                  </span>
                {/if}
              </div>
              {#if !isEditing}
                <ReplyActions
                  {reply}
                  {teamId}
                  hovering={hover.current}
                  {dropdownOpen}
                  onReplyClick={onReplySelect}
                  {canEdit}
                  onEdit={handleEdit}
                  live={interactive.ready}
                  onEmojiPickerOpenChange={(open) => {
                    if (open) {
                      contextMenuOpen = false;
                    }
                  }}
                />
              {/if}
            </div>

            {#if isEditing}
              <EditCommentEditor
                class="mt-1 pl-8"
                commentId={reply.id}
                postId={reply.postId}
                originalContent={reply.content as JSONContent}
                {editKey}
              />
            {:else}
              <div class="relative">
                <MaybeStaticContent
                  content={reply.content as JSONContent}
                  memoKey={`${reply.id}:${reply.updatedAt}`}
                  config={READ_ONLY_RICH_TEXT_CONFIG}
                  type="comments"
                  imageColumn={SUBREPLY_IMAGE_COLUMN}
                  {@attach textReactions.anchors.attachment}
                  {...textReactions.bodyAttributes}
                  class="mb-1 mt-1 pl-8 text-base [@container_reply_(max-width:479px)]:my-0.5 [@container_reply_(max-width:479px)]:text-sm"
                />
                <TextReactionMarkers anchors={textReactions.anchors} />
              </div>
            {/if}

            {#if !isEditing}
              <ReplyReactionList {reply} {teamId} live={interactive.ready} class="p-0 pl-8" />
            {/if}
          </div>
        </div>
      </div>
    </div>
  </DropdownContextMenu.Area>
  {#if dropdownOpen || contextMenuOpen}
    <ReplyDropdownContents
      {reply}
      isSubReply
      onDelete={() => (deleteDialogOpen = true)}
      onEdit={handleEdit}
      {onReplySelect}
      {teamSlug}
    />
  {/if}
</DropdownContextMenu.Root>

<ReplyTextReactions
  anchors={textReactions.anchors}
  target={textReactions.target}
  live={interactive.ready}
/>
