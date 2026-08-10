<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { JSONContent } from "@tiptap/core";
  import type { ConversationEvent } from "$lib/components/teams/postView/types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { createId } from "@paralleldrive/cuid2";
  import { MaybeStaticContent } from "@reintersect/tiptap/svelte";
  import { Button, DropdownContextMenu, Separator, Timestamp } from "@reintersect/ui";
  import {
    CONVERSATION_EVENTS_INITIAL_PAGE_SIZE,
    getConversationEventPageQuery,
    mutators,
    queries,
  } from "@reintersect/zero";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import PostReactionList from "$lib/components/reactions/PostReactionList.svelte";
  import { HereIndicator } from "$lib/components/teams";
  import PostActionsDropdown from "$lib/components/teams/PostActionsDropdown.svelte";
  import PostPreviewDropdownActions from "$lib/components/teams/PostPreviewDropdownActions.svelte";
  import PostPreviewSubscriptionIndicator from "$lib/components/teams/PostPreviewSubscriptionIndicator.svelte";
  import Actions from "$lib/components/teams/postView/Actions.svelte";
  import Author from "$lib/components/teams/postView/Author.svelte";
  import ConversationEventRow from "$lib/components/teams/postView/ConversationEventRow.svelte";
  import CreateNewPostReply from "$lib/components/teams/postView/CreateNewPostReply.svelte";
  import { provideCommentSubscriptionState } from "$lib/components/teams/postView/commentSubscriptionState.svelte";
  import EditPostEditor from "$lib/components/teams/postView/EditPostEditor.svelte";
  import Header from "$lib/components/teams/postView/Header.svelte";
  import ReplyCounter from "$lib/components/teams/postView/ReplyCounter.svelte";
  import ReplySkeleton from "$lib/components/teams/postView/ReplySkeleton.svelte";
  import { provideReadMarkQueue } from "$lib/components/teams/postView/readMarkQueue.svelte";
  import { provideThreadComposerState } from "$lib/components/teams/postView/threadComposerState.svelte";
  import EditedTimestamp from "$lib/components/ui/EditedTimestamp.svelte";
  import { useZero, ZeroVirtualizer, type ZeroVirtualizerRef } from "$lib/components/zero";
  import { usePostPresence } from "$lib/hooks";
  import { shouldOpenRichContentContextMenu } from "$lib/richContentContextMenu";
  import { editDrafts, postContentEditKey, postTitleEditKey } from "$lib/stores/editDrafts.svelte";
  import { testIdProps } from "$lib/utils";

  interface Props {
    post: NonNullable<QueryResultType<typeof queries.posts.thisPost>>;
    teamSlug: string;
  }

  const { post, teamSlug }: Props = $props();

  const auth = useAuthContext();

  provideThreadComposerState();

  let virtualizer = $state<ZeroVirtualizerRef>();

  provideCommentSubscriptionState(() => ({
    events: (virtualizer?.getItems() as ConversationEvent[] | undefined) ?? [],
    complete: virtualizer?.getDetails()?.type === "complete",
  }));

  provideReadMarkQueue(() => post.id);

  const isSubscribed = $derived(
    post.subscribers?.teamMember?.memberId === auth.memberId &&
      post.subscribers?.receiveNotifications,
  );

  const titleEditKey = $derived(postTitleEditKey(post.id));
  const contentEditKey = $derived(postContentEditKey(post.id));
  const isEditing = $derived(editDrafts.has(contentEditKey));
  const isOwnPost = $derived(post.author?.user?.id === auth.userId);
  const presence = usePostPresence(() => post.id, { viewing: true });

  const handleEdit = () => {
    editDrafts.start(titleEditKey, post.title as unknown as JSONContent);
    editDrafts.start(contentEditKey, post.content as JSONContent);
  };

  const z = useZero();

  const handleSubscribe = () => {
    z.mutate(
      mutators.post.subscribeComments({
        postId: post.id,
        id: createId(),
        receiveNotifications: true,
      }),
    );
  };
  const handleUnsubscribe = () => {
    z.mutate(
      mutators.post.subscribeComments({
        postId: post.id,
        id: createId(),
        receiveNotifications: false,
      }),
    );
  };
</script>

<Header {post} {teamSlug} />

<div
  class="mx-auto flex max-w-screen-xl flex-col gap-6 p-4 pb-3 pt-4 sm:p-6 sm:pb-3 lg:p-8 lg:pb-3 lg:pt-4"
>
  <DropdownContextMenu.Root exclusive>
    <DropdownContextMenu.Area disabled={isEditing} shouldOpen={shouldOpenRichContentContextMenu}>
      <div class="flex flex-col gap-6">
        <div class="flex items-center justify-between">
          <Author {post} />
          <div class="ml-auto flex items-center gap-2">
            <Timestamp time={post.createdAt} />
            {#if post.editedAt}
              <EditedTimestamp editedAt={post.editedAt} />
            {/if}
            <PostPreviewSubscriptionIndicator postId={post.id} />
            <PostActionsDropdown {...testIdProps("postActions")} postId={post.id} {teamSlug} />
          </div>
        </div>

        {#if isEditing}
          <EditPostEditor postId={post.id} {titleEditKey} {contentEditKey} />
        {:else}
          <MaybeStaticContent
            {...testIdProps("postTitle")}
            content={post.title as unknown as JSONContent}
            type="title"
            config={{
              autofocus: false,
              disableDefaultExtensions: true,
            }}
            class="text-2xl font-semibold tracking-tight sm:text-3xl"
          />

          <MaybeStaticContent
            {...testIdProps("postContent")}
            content={post.content as JSONContent}
            config={{
              autofocus: false,
            }}
            type="posts"
            class="post-body-content text-sm sm:text-base"
          />
        {/if}

        {#if !isEditing}
          <div class="flex flex-wrap items-center gap-0">
            <PostReactionList {post} hideTooltipOnPhone />
            <Actions {post} {teamSlug} />
          </div>
        {/if}
      </div>
    </DropdownContextMenu.Area>
    <PostPreviewDropdownActions
      {post}
      {teamSlug}
      redirectToCircleAfterDelete
      onEdit={isOwnPost ? handleEdit : undefined}
    />
  </DropdownContextMenu.Root>

  <Separator />

  <div class="-mb-2 flex items-center gap-3">
    <p class="text-lg font-semibold">Activity</p>

    <ReplyCounter {post} />

    {#if presence.viewerCount > 0}
      <HereIndicator count={presence.viewerCount} />
    {/if}

    <Button
      variant="ghost"
      size="sm"
      class="ml-auto text-muted-foreground hover:text-primary"
      onclick={isSubscribed ? handleUnsubscribe : handleSubscribe}
    >
      {#if isSubscribed}
        Unsubscribe
      {:else}
        Subscribe
      {/if}
    </Button>
  </div>
</div>

<ZeroVirtualizer
  bind:this={virtualizer}
  scrollRef="mainContent"
  dir="forward"
  listContextParams={{ postId: post.id }}
  getSingleQuery={(id) => queries.events.conversationEventById({ id })}
  toStartRow={(row) => row}
  getPageQuery={(limit, start, dir) =>
    getConversationEventPageQuery({ limit, start, dir, postId: post.id })}
  getRowKey={(row) => row.replyId ?? row.id}
  basePageSize={CONVERSATION_EVENTS_INITIAL_PAGE_SIZE}
  totalCount={post.eventCount}
  itemSize={200}
>
  {#snippet children(event, _index, _previousEvent, nextEvent)}
    <ConversationEventRow {event} {nextEvent} {teamSlug} />
  {/snippet}
  {#snippet loadingMoreItems()}
    <div class="flex items-center justify-center gap-2 py-4 pt-10 text-muted-foreground">
      <LoaderCircle class="size-5 animate-spin" />
    </div>
  {/snippet}
  {#snippet skeleton()}
    <div class="flex flex-col gap-4">
      <ReplySkeleton />
      <ReplySkeleton />
    </div>
  {/snippet}
</ZeroVirtualizer>

<CreateNewPostReply {post} />
