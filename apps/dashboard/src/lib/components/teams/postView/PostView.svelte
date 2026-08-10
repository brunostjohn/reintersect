<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { JSONContent } from "@tiptap/core";
  import type { ConversationEvent } from "$lib/components/teams/postView/types";
  import { createId } from "@paralleldrive/cuid2";
  import { decodeUlidTime, ULID_LENGTH } from "@reintersect/database/ulid";
  import { MaybeStaticContent } from "@reintersect/tiptap/svelte";
  import { Button, DropdownContextMenu, Separator, Timestamp } from "@reintersect/ui";
  import {
    CONVERSATION_EVENTS_PAGE_SIZE,
    getConversationEventCursorPageQuery,
    getConversationEventPageQuery,
    mutators,
    queries,
  } from "@reintersect/zero";
  import { interpolateUlidStartRow, type UlidStartRow } from "@reintersect/zero/helpers";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import PostReactionList from "$lib/components/reactions/PostReactionList.svelte";
  import { HereIndicator } from "$lib/components/teams";
  import DeletePostDialog from "$lib/components/teams/DeletePostDialog.svelte";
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
  import {
    useStickToBottom,
    useZero,
    useZeroQuery,
    ZeroVirtualizer,
    type ZeroVirtualizerStore,
  } from "$lib/components/zero";
  import { usePermalinkHash, usePostPresence } from "$lib/hooks";
  import { shouldOpenRichContentContextMenu } from "$lib/richContentContextMenu";
  import { useAppShellContext } from "$lib/stores/appShell.svelte";
  import { editDrafts, postContentEditKey, postTitleEditKey } from "$lib/stores/editDrafts.svelte";
  import { testIdProps } from "$lib/utils";

  interface Props {
    post: NonNullable<QueryResultType<typeof queries.posts.thisPost>>;
    teamSlug: string;
  }

  const { post, teamSlug }: Props = $props();

  const auth = useAuthContext();
  const appShell = useAppShellContext();
  const permalink = usePermalinkHash(() => "reply");

  provideThreadComposerState();

  let virtualizer = $state.raw<ZeroVirtualizerStore<unknown, ConversationEvent, UlidStartRow>>();

  let composerFocused = $state(false);
  let stickyIntent = $state(false);
  $effect(() => {
    if (composerFocused) {
      stickyIntent = true;
      return;
    }
    if (!stickyIntent) return;
    const timeout = setTimeout(() => {
      stickyIntent = false;
    }, 5000);
    return () => clearTimeout(timeout);
  });

  useStickToBottom(
    () => virtualizer,
    () => ({ enabled: stickyIntent, slack: 600 }),
  );

  const estimateStartRowAt = (index: number) => {
    const items = virtualizer?.items ?? [];
    const shallowest = items.find((item) => item.row !== undefined);
    const deepest = items.findLast((item) => item.row !== undefined);
    if (
      shallowest?.row === undefined ||
      deepest?.row === undefined ||
      deepest.index <= shallowest.index
    ) {
      return null;
    }

    const oldestMs = decodeUlidTime(shallowest.row.sortPath.slice(0, ULID_LENGTH));
    const newestMs = decodeUlidTime(deepest.row.sortPath.slice(0, ULID_LENGTH));
    const perRowMs = Math.max(1, (newestMs - oldestMs) / (deepest.index - shallowest.index));
    const firstRowMs = oldestMs - shallowest.index * perRowMs;
    return interpolateUlidStartRow({
      index,
      count: post.eventCount,
      firstRowMs,
      lastRowMs: Math.min(Date.now(), firstRowMs + perRowMs * post.eventCount),
    });
  };

  const postSubscription = useZeroQuery(() => queries.posts.isSubscribed({ postId: post.id }));

  provideCommentSubscriptionState(() => ({
    events: virtualizer?.loadedRows ?? [],
    complete: virtualizer?.complete ?? false,
    postWatermark: {
      lastSeenTime: postSubscription.current?.lastSeenReplyTime,
      complete: postSubscription.details?.type === "complete",
    },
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
  let deleteDialogOpen = $state(false);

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
  {#if deleteDialogOpen}
    <DeletePostDialog
      bind:open={deleteDialogOpen}
      postId={post.id}
      {teamSlug}
      redirectToCircleAfterDelete
    />
  {/if}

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
            memoKey={`${post.id}:title:${post.updatedAt}`}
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
            memoKey={`${post.id}:${post.updatedAt}`}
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
      onDelete={() => (deleteDialogOpen = true)}
      onEdit={isOwnPost ? handleEdit : undefined}
    />
  </DropdownContextMenu.Root>

  <Separator />

  <div class="-mb-2 flex min-h-8 items-center gap-3">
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
  bind:virtualizer
  getScrollElement={() => appShell.mainContent}
  historyKey={`post-${post.id}`}
  scrollState={permalink.id === null ? undefined : null}
  permalinkID={permalink.id}
  listDir="forward"
  listContextParams={{ postId: post.id }}
  getSingleQuery={({ id }) => ({
    query: queries.events.conversationEventByReplyId({
      postId: post.id,
      teamId: post.teamId,
      replyId: id,
    }),
    options: { ttl: "1m" },
  })}
  toStartRow={(row) => ({ id: row.id, sortPath: row.sortPath })}
  {estimateStartRowAt}
  getPageQuery={({ limit, start, dir }) => ({
    query: getConversationEventPageQuery({
      limit,
      start,
      dir,
      postId: post.id,
      teamId: post.teamId,
    }),
    options: { ttl: "1m" },
  })}
  getCursorPageQuery={({ limit, start, dir }) => ({
    query: getConversationEventCursorPageQuery({
      limit,
      start,
      dir,
      postId: post.id,
      teamId: post.teamId,
    }),
    options: { ttl: "1m" },
  })}
  getRowKey={(row) => row.replyId ?? row.id}
  minPageSize={CONVERSATION_EVENTS_PAGE_SIZE}
  count={post.eventCount || undefined}
  itemSize={180}
  overscan={10}
  class="spacer-tiles-reply mx-auto max-w-screen-xl"
>
  {#snippet children(event, _index, _previousEvent, nextEvent)}
    <ConversationEventRow {event} {nextEvent} {teamSlug} />
  {/snippet}
  {#snippet placeholder()}
    <ReplySkeleton />
  {/snippet}
  {#snippet permalinkNotFound()}
    <p class="p-8 text-center text-muted-foreground">The linked reply is no longer available.</p>
  {/snippet}

  {#snippet skeleton()}
    {#if post.eventCount > 0}
      <ReplySkeleton />
      <ReplySkeleton />
      <ReplySkeleton />
    {/if}
  {/snippet}
</ZeroVirtualizer>

<CreateNewPostReply {post} bind:focused={composerFocused} />
