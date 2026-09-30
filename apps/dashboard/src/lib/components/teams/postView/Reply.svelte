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
  import { Badge, cn, DropdownContextMenu, Timestamp } from "@reintersect/ui";
  import { REPLY_IMAGE_COLUMN } from "$lib/attachments/imageSources";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { ActorAvatar, ActorChip, IdentityName } from "$lib/components/identity";
  import DeleteReplyDialog from "$lib/components/teams/postView/DeleteReplyDialog.svelte";
  import EditCommentEditor from "$lib/components/teams/postView/EditCommentEditor.svelte";
  import { ReplyHint } from "$lib/components/teams/postView/hints";
  import { newReplyIndicatorExit } from "$lib/components/teams/postView/newReplyIndicator.svelte";
  import { provideReplyReferenceHost } from "$lib/components/teams/postView/postReferenceHost.svelte";
  import { usePostVideoMoments } from "$lib/components/teams/postView/postVideoMoments.svelte";
  import ReplyActions from "$lib/components/teams/postView/ReplyActions.svelte";
  import ReplyDropdownContents from "$lib/components/teams/postView/ReplyDropdownContents.svelte";
  import ReplyReactionList from "$lib/components/teams/postView/ReplyReactionList.svelte";
  import ReplySubscriptionIndicator from "$lib/components/teams/postView/ReplySubscriptionIndicator.svelte";
  import { replyPermissions } from "$lib/components/teams/postView/replyPermissions";
  import { useThreadComposerState } from "$lib/components/teams/postView/threadComposerState.svelte";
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
    teamId: string;
    teamSlug: string;
    onDeleted: () => void;
  }

  const { reply, teamId, teamSlug, onDeleted }: Props = $props();

  const auth = useAuthContext();
  const composer = useThreadComposerState();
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
          return reply.id;
        },
      }),
    );
  }

  const seen = useCommentReadObserver(
    () => reply,
    () => interactive.ready,
  );

  const textReactions = useReplyTextReactions(() => reply);

  const handleReplyClick = () => {
    composer.open(reply.id);
  };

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

<div
  class="flex flex-col"
  id={`reply-${reply.id}`}
  bind:this={rowElement}
  {@attach seen.attachment}
>
  {#if deleteDialogOpen}
    <DeleteReplyDialog bind:open={deleteDialogOpen} {reply} {onDeleted} />
  {/if}

  <DropdownContextMenu.Root bind:dropdownOpen bind:contextMenuOpen exclusive>
    <DropdownContextMenu.Area
      disabled={isEditing}
      shouldOpen={shouldOpenRichContentContextMenu}
      class={cn(
        "pt-4 [@container_reply_(max-width:479px)]:pt-2.5",
        isEditing ? "pb-2" : "pb-4 [@container_reply_(max-width:479px)]:pb-2.5",
      )}
    >
      <div
        class="relative flex flex-col gap-2 [@container_reply_(max-width:479px)]:gap-1.5"
        {@attach hover.attachment}
      >
        <div
          class="relative flex items-center gap-2 px-4 [@container_reply_(max-width:479px)]:px-3"
        >
          <ActorAvatar identity={author} sizes="24px" class="size-6" />
          <div class="flex min-w-0 flex-col gap-1">
            <div class="flex flex-wrap items-center gap-1.5">
              <p
                class="text-sm font-medium leading-none [@container_reply_(max-width:479px)]:text-[13px]"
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
              <ReplySubscriptionIndicator commentId={reply.id} live={interactive.ready} />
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
          </div>
          {#if !isEditing}
            <ReplyActions
              {reply}
              {teamId}
              hovering={hover.current}
              onReplyClick={handleReplyClick}
              {dropdownOpen}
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
            class="mt-1 px-4 [@container_reply_(max-width:479px)]:px-3"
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
              imageColumn={REPLY_IMAGE_COLUMN}
              {@attach textReactions.anchors.attachment}
              {...textReactions.bodyAttributes}
              class="mb-1 mt-1 px-4 text-base [@container_reply_(max-width:479px)]:my-0.5 [@container_reply_(max-width:479px)]:px-3 [@container_reply_(max-width:479px)]:text-sm"
            />
            <TextReactionMarkers anchors={textReactions.anchors} />
          </div>
        {/if}
        {#if !isEditing}
          <ReplyHint postId={reply.postId} replyId={reply.id} />
          <ReplyReactionList
            {reply}
            {teamId}
            live={interactive.ready}
            class="px-4 [@container_reply_(max-width:479px)]:px-3"
          />
        {/if}
      </div>
    </DropdownContextMenu.Area>
    {#if dropdownOpen || contextMenuOpen}
      <ReplyDropdownContents
        {reply}
        onDelete={() => (deleteDialogOpen = true)}
        onEdit={handleEdit}
        onReplySelect={handleReplyClick}
        {teamSlug}
      />
    {/if}
  </DropdownContextMenu.Root>

  <ReplyTextReactions
    anchors={textReactions.anchors}
    target={textReactions.target}
    live={interactive.ready}
  />
</div>
