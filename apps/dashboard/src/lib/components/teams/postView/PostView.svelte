<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { VideoReactionPickerArgs } from "@reintersect/ui/video-player";
  import type { JSONContent } from "@tiptap/core";
  import type { ExecuteSource } from "$lib/analytics/types";
  import type { ConversationEvent } from "$lib/components/teams/postView/types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { NotificationKeys } from "@reintersect/effect/schema";
  import { getQuoteSources } from "@reintersect/tiptap/isomorphic";
  import {
    MaybeStaticContent,
    provideDecisionContext,
    READ_ONLY_RICH_TEXT_CONFIG,
    READ_ONLY_TITLE_CONFIG,
  } from "@reintersect/tiptap-svelte";
  import { DropdownContextMenu, Separator, Timestamp } from "@reintersect/ui";
  import {
    CONVERSATION_EVENTS_PAGE_SIZE,
    getConversationEventPageQuery,
    queries,
  } from "@reintersect/zero";
  import { analytics } from "$lib/analytics";
  import { POST_IMAGE_COLUMN } from "$lib/attachments/imageSources";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { CallsBlock } from "$lib/components/calls/block";
  import { providePostCallsState } from "$lib/components/calls/postCallsState.svelte";
  import ScheduleCallDialog from "$lib/components/calls/ScheduleCallDialog.svelte";
  import PostReactionList from "$lib/components/reactions/PostReactionList.svelte";
  import SlackOriginLine from "$lib/components/slackArchive/SlackOriginLine.svelte";
  import { useSlackImportFlag } from "$lib/components/slackImport/useSlackImportFlag.svelte";
  import { HereIndicator } from "$lib/components/teams";
  import { isUnpromotedAppConversation } from "$lib/components/teams/apps/appConversation";
  import { useAppConversationDwell } from "$lib/components/teams/apps/useAppConversationDwell.svelte";
  import DeletePostDialog from "$lib/components/teams/DeletePostDialog.svelte";
  import PostActionsDropdown from "$lib/components/teams/PostActionsDropdown.svelte";
  import PostPreviewDropdownActions from "$lib/components/teams/PostPreviewDropdownActions.svelte";
  import PostPreviewSubscriptionIndicator from "$lib/components/teams/PostPreviewSubscriptionIndicator.svelte";
  import Actions from "$lib/components/teams/postView/Actions.svelte";
  import AppConversationNotice from "$lib/components/teams/postView/AppConversationNotice.svelte";
  import Author from "$lib/components/teams/postView/Author.svelte";
  import { AgentRunsBlock } from "$lib/components/teams/postView/agentRuns";
  import ConversationEventRow from "$lib/components/teams/postView/ConversationEventRow.svelte";
  import CreateNewPostReply from "$lib/components/teams/postView/CreateNewPostReply.svelte";
  import { provideCommentSubscriptionState } from "$lib/components/teams/postView/commentSubscriptionState.svelte";
  import DecisionBlock from "$lib/components/teams/postView/DecisionBlock.svelte";
  import { useDecisionPermalink } from "$lib/components/teams/postView/decisionPermalink.svelte";
  import EditPostEditor from "$lib/components/teams/postView/EditPostEditor.svelte";
  import ExecuteConversationDialog from "$lib/components/teams/postView/ExecuteConversationDialog.svelte";
  import FloatingPostHeader from "$lib/components/teams/postView/FloatingPostHeader.svelte";
  import { floatingReplyPane } from "$lib/components/teams/postView/floatingReplyPane.svelte";
  import Header from "$lib/components/teams/postView/Header.svelte";
  import ConversationNudge from "$lib/components/teams/postView/nudges/ConversationNudge.svelte";
  import { useConversationNudges } from "$lib/components/teams/postView/nudges/useConversationNudges.svelte";
  import { pinnedPostHeader } from "$lib/components/teams/postView/pinnedPostHeader.svelte";
  import { providePostDecisionState } from "$lib/components/teams/postView/postDecisionState.svelte";
  import {
    type PostExecuteOpenOptions,
    providePostExecuteState,
  } from "$lib/components/teams/postView/postExecuteState.svelte";
  import { providePostReferenceHost } from "$lib/components/teams/postView/postReferenceHost.svelte";
  import { providePostUnread } from "$lib/components/teams/postView/postUnread.svelte";
  import { preloadQuoteSources } from "$lib/components/teams/postView/preloadQuoteSources";
  import { providePostVideo } from "$lib/components/teams/postView/providePostVideo.svelte";
  import { provideQuoteComposer } from "$lib/components/teams/postView/quoteComposer.svelte";
  import ReplyCounter from "$lib/components/teams/postView/ReplyCounter.svelte";
  import ReplySkeleton from "$lib/components/teams/postView/ReplySkeleton.svelte";
  import ResolveConversationDialog from "$lib/components/teams/postView/ResolveConversationDialog.svelte";
  import { provideReadMarkQueue } from "$lib/components/teams/postView/readMarkQueue.svelte";
  import { provideReplyComposerTarget } from "$lib/components/teams/postView/replyComposerTarget.svelte";
  import { PostResources } from "$lib/components/teams/postView/resources";
  import { provideThreadComposerState } from "$lib/components/teams/postView/threadComposerState.svelte";
  import { threadFollow } from "$lib/components/teams/postView/threadFollow.svelte";
  import UnreadReplies from "$lib/components/teams/postView/UnreadReplies.svelte";
  import UpdateDecisionDialog from "$lib/components/teams/UpdateDecisionDialog.svelte";
  import PostTextReactionSurfaces from "$lib/components/textReactions/PostTextReactionSurfaces.svelte";
  import TextReactionMarkers from "$lib/components/textReactions/TextReactionMarkers.svelte";
  import { usePostTextReactions } from "$lib/components/textReactions/usePostTextReactions.svelte";
  import EditedTimestamp from "$lib/components/ui/EditedTimestamp.svelte";
  import WorkspaceEmojiPicker from "$lib/components/ui/WorkspaceEmojiPicker.svelte";
  import {
    useZero,
    useZeroQuery,
    ZeroVirtualList,
    type ZeroVirtualListController,
  } from "$lib/components/zero";
  import { reactionKeyForPick } from "$lib/customEmoji";
  import { useNotificationRead, usePermalinkHash, usePostPresence } from "$lib/hooks";
  import { useAssetDeepLink } from "$lib/hooks/useAssetDeepLink.svelte";
  import { actorIdentity, isOwnedBy } from "$lib/identity/actorIdentity";
  import { shouldOpenRichContentContextMenu } from "$lib/richContentContextMenu";
  import { useAppShellContext } from "$lib/stores/appShell.svelte";
  import { useAppStartupReady } from "$lib/stores/appStartup.svelte";
  import {
    commentEditKey,
    editDrafts,
    postContentEditKey,
    postTitleEditKey,
  } from "$lib/stores/editDrafts.svelte";
  import { testIdProps } from "$lib/utils";

  interface Props {
    post: NonNullable<QueryResultType<typeof queries.posts.thisPost>>;
    teamSlug: string;
  }

  const { post, teamSlug }: Props = $props();

  const auth = useAuthContext();
  const zero = useZero();
  const appShell = useAppShellContext();
  const pane = floatingReplyPane(() => appShell.mainContent);
  const permalink = usePermalinkHash(() => "reply");
  useAssetDeepLink({ source: "read_only" });

  const slackImportFlag = useSlackImportFlag();
  const slackOriginQuery = useZeroQuery(() =>
    slackImportFlag.flagValue ? queries.slackArchive.originForPost({ postId: post.id }) : undefined,
  );

  const threadComposer = provideThreadComposerState();
  provideQuoteComposer(threadComposer, () => post.id);
  const textReactions = usePostTextReactions(() => post);
  const decisions = providePostDecisionState(() => post);
  provideDecisionContext(() => ({ post, decision: decisions.decision }));
  providePostReferenceHost(() => post.id);
  const decisionPermalink = useDecisionPermalink(() => decisions.decision !== null);

  providePostVideo(() => post, videoReactionPicker);

  let controller =
    $state.raw<ZeroVirtualListController<ConversationEvent, { id: string; sortPath: string }>>();
  const latestOwnReply = useZeroQuery(() =>
    queries.replies.latestOwnInPost({ postId: post.id, teamId: post.teamId }),
  );

  const quoteSources = $derived(
    getQuoteSources(
      post.content as JSONContent,
      ...(controller?.loadedRows.map((event) => event.reply?.content as JSONContent | undefined) ??
        []),
    ),
  );
  $effect(() => {
    const client = zero.current;
    if (!client) return;

    return preloadQuoteSources(quoteSources, (source) =>
      client.preload(queries.citations.citedSource({ kind: source.kind, ref: source.id }), {
        ttl: "2m",
      }),
    );
  });

  let composerHeight = $state(0);
  let composerViewportInsetHeight = $state(0);
  let composerRef = $state<HTMLDivElement>();
  const follow = threadFollow(() => ({
    postId: post.id,
    teamId: post.teamId,
    composer: threadComposer,
    controller,
  }));
  const unread = providePostUnread(() => ({
    postId: post.id,
    teamId: post.teamId,
    viewport: controller?.viewportRows ?? null,
    viewportPosition: controller?.viewportPosition ?? null,
  }));
  provideCommentSubscriptionState(() => ({
    events: controller?.loadedRows ?? [],
    complete: controller?.complete ?? false,
  }));

  provideReadMarkQueue(() => post.id);
  provideReplyComposerTarget();
  useNotificationRead(() =>
    isUnpromotedAppConversation(post) ? NotificationKeys.post(post.id) : undefined,
  );
  useAppConversationDwell(() => ({ post }));

  const titleEditKey = $derived(postTitleEditKey(post.id));
  const contentEditKey = $derived(postContentEditKey(post.id));
  const isEditing = $derived(editDrafts.has(contentEditKey));
  let titleRef = $state<HTMLDivElement>();
  let floatingHeaderRef = $state<HTMLDivElement>();
  const hasDesktopHeader = $derived((pane.bounds?.width ?? 0) >= 640);
  const pinnedHeader = pinnedPostHeader(() => ({
    scrollElement: appShell.mainContent,
    title: titleRef,
    header: floatingHeaderRef,
    enabled: hasDesktopHeader && !isEditing,
  }));

  const backToTop = () => {
    controller?.scrollToStart();
    analytics.capture("post_navigation_requested", { post_id: post.id, destination: "top" });
  };

  const editLastOwnReply = () => {
    const reply = latestOwnReply.current;
    if (!(reply?.event && controller)) return false;

    const editKey = commentEditKey(reply.id);
    controller.navigateToKey(reply.id, { id: reply.event.id, sortPath: reply.event.sortPath });
    if (!editDrafts.has(editKey)) editDrafts.start(editKey, reply.content as JSONContent);
    analytics.capture("post_reply_edit_requested", {
      post_id: post.id,
    });
    return true;
  };

  const isOwnPost = $derived(isOwnedBy(post.authorId, auth.memberId));
  const authorName = $derived(
    actorIdentity(post.author, { fallbackId: post.authorId, teamSlug }).name,
  );
  const presence = usePostPresence(() => post.id, { viewing: true });
  let resolveDialogOpen = $state(false);
  const openResolveDialog = () => {
    if (decisions.decided) updateDecisionDialogOpen = true;
    else resolveDialogOpen = true;
  };
  let deleteDialogOpen = $state(false);
  let updateDecisionDialogOpen = $state(false);
  let executeDialogOpen = $state(false);
  let executeSource = $state<ExecuteSource>("actions_bar");
  let executeFocusReplyId = $state<string | undefined>();
  const openExecuteDialog = ({ source, focusReplyId }: PostExecuteOpenOptions) => {
    executeSource = source;
    executeFocusReplyId = focusReplyId;
    executeDialogOpen = true;
  };

  providePostExecuteState(() => ({
    postId: post.id,
    teamId: post.teamId,
    open: openExecuteDialog,
  }));

  let scheduleCallOpen = $state(false);
  providePostCallsState(() => ({
    postId: post.id,
    teamId: post.teamId,
    teamSlug,
    onSchedule: () => (scheduleCallOpen = true),
  }));

  const nudges = useConversationNudges(() => post);

  const handleUpdateDecision = (resolutionNote?: JSONContent) =>
    decisions.resolve({ mode: "resolve", resolutionNote }, "update_dialog");

  const handleEdit = () => {
    editDrafts.start(titleEditKey, post.title as unknown as JSONContent);
    editDrafts.start(contentEditKey, post.content as JSONContent);
  };

  const compareEvents = (a: ConversationEvent, b: ConversationEvent) => {
    if (a.sortPath === b.sortPath) return 0;
    return a.sortPath < b.sortPath ? -1 : 1;
  };

  const hasRows = $derived((controller?.total ?? 0) > 0);
  useAppStartupReady(
    () =>
      controller !== undefined &&
      (controller.error !== undefined ||
        controller.navigationFailed ||
        (!(controller.openingPending || controller.navigationPending) &&
          (hasRows || controller.complete))),
  );

  let painted = $state(false);
  $effect(() => {
    if (painted || !hasRows) return;

    const frames = { id: 0 };
    frames.id = requestAnimationFrame(() => {
      frames.id = requestAnimationFrame(() => (painted = true));
    });
    return () => cancelAnimationFrame(frames.id);
  });
  const replyOverscan = $derived(painted ? 10 : 1);
  const startCovered = $derived(
    (permalink.id !== null && controller?.provenStart !== true) ||
      (hasRows && controller?.provenStart === false),
  );
</script>

{#snippet videoReactionPicker({ onSelect, fullWidth }: VideoReactionPickerArgs)}
  <WorkspaceEmojiPicker
    {fullWidth}
    surface="reaction"
    teamId={post.teamId}
    onPick={(pick) => onSelect(reactionKeyForPick(pick))}
  />
{/snippet}

<Header {post} {teamSlug} />
<PostTextReactionSurfaces anchors={textReactions.anchors} target={textReactions.target} />

<ResolveConversationDialog
  bind:open={resolveDialogOpen}
  postId={post.id}
  teamId={post.teamId}
  isUpdate={decisions.decided}
/>

{#if hasDesktopHeader && pane.bounds}
  <FloatingPostHeader
    {post}
    {teamSlug}
    viewerCount={presence.viewerCount}
    visible={pinnedHeader.visible}
    bounds={pane.bounds}
    bind:ref={floatingHeaderRef}
    onBackToTop={backToTop}
    onResolve={openResolveDialog}
    onDelete={() => (deleteDialogOpen = true)}
    onUpdateDecision={() => (updateDecisionDialogOpen = true)}
    onExecute={() => openExecuteDialog({ source: "actions_bar" })}
    onEdit={isOwnPost ? handleEdit : undefined}
  />
{/if}

<article
  aria-label={m.circles_post_original_label()}
  class="relative mx-auto flex max-w-screen-xl flex-col gap-6 p-4 pb-3 pt-4 sm:p-6 sm:pb-3 lg:p-8 lg:pb-3 lg:pt-4"
  inert={startCovered && !isEditing}
>
  {#if updateDecisionDialogOpen}
    <UpdateDecisionDialog bind:open={updateDecisionDialogOpen} onConfirm={handleUpdateDecision} />
  {/if}
  {#if executeDialogOpen}
    <ExecuteConversationDialog
      bind:open={executeDialogOpen}
      postId={post.id}
      teamId={post.teamId}
      circle={post.team ? { emoji: post.team.emoji, name: post.team.name } : null}
      focusReplyId={executeFocusReplyId}
      source={executeSource}
    />
  {/if}
  {#if scheduleCallOpen}
    <ScheduleCallDialog
      bind:open={scheduleCallOpen}
      postId={post.id}
      teamId={post.teamId}
      {teamSlug}
    />
  {/if}
  {#if deleteDialogOpen}
    <DeletePostDialog
      bind:open={deleteDialogOpen}
      postId={post.id}
      {teamSlug}
      authorId={post.authorId}
      {authorName}
      redirectToCircleAfterDelete
    />
  {/if}

  <DropdownContextMenu.Root exclusive>
    <DropdownContextMenu.Area disabled={isEditing} shouldOpen={shouldOpenRichContentContextMenu}>
      <div class="flex flex-col gap-6">
        <div class="flex items-center justify-between">
          <Author {post} {teamSlug} />
          <div class="ml-auto flex items-center gap-2">
            <Timestamp time={post.createdAt} />
            {#if post.editedAt}
              <EditedTimestamp editedAt={post.editedAt} />
            {/if}
            <PostPreviewSubscriptionIndicator
              postId={post.id}
              subscriber={post.subscribers ?? null}
            />
            <PostActionsDropdown {...testIdProps("postActions")} postId={post.id} {teamSlug} />
          </div>
        </div>

        {#if isEditing}
          <EditPostEditor
            originalContent={post.content as JSONContent}
            postId={post.id}
            {titleEditKey}
            {contentEditKey}
          />
        {:else}
          <div bind:this={titleRef}>
            <MaybeStaticContent
              {...testIdProps("postTitle")}
              content={post.title as unknown as JSONContent}
              memoKey={`${post.id}:title:${post.updatedAt}`}
              type="title"
              config={READ_ONLY_TITLE_CONFIG}
              class="text-2xl font-semibold tracking-tight sm:text-3xl"
            />
          </div>

          <div class="[&:not(:has(*))]:hidden" {@attach decisionPermalink.scroll}>
            <DecisionBlock teamId={post.teamId} />
          </div>
          <ConversationNudge {nudges} kind="decide" />

          <div class="relative">
            <MaybeStaticContent
              {...testIdProps("postContent")}
              content={post.content as JSONContent}
              memoKey={`${post.id}:${post.updatedAt}`}
              config={READ_ONLY_RICH_TEXT_CONFIG}
              type="posts"
              imageColumn={POST_IMAGE_COLUMN}
              {@attach textReactions.anchors.attachment}
              data-anchor-kind="post"
              data-anchor-id={post.id}
              data-anchor-post-id={post.id}
              data-anchor-team-id={post.teamId}
              class="post-body-content text-base"
            />
            <TextReactionMarkers anchors={textReactions.anchors} />
          </div>

          {#if slackOriginQuery.current}
            <SlackOriginLine
              channelName={slackOriginQuery.current.slackChannelName}
              href={`/circles/${teamSlug}/slack#message-${slackOriginQuery.current.id}`}
            />
          {/if}

          <AgentRunsBlock postId={post.id} teamId={post.teamId} />
          <PostResources postId={post.id} />
          <CallsBlock postId={post.id} teamId={post.teamId} {teamSlug} />
          <ConversationNudge {nudges} kind="execute" />

          <div class="flex flex-wrap items-center gap-0">
            <PostReactionList {post} />
            <Actions
              {post}
              onResolve={openResolveDialog}
              onExecute={() => openExecuteDialog({ source: "actions_bar" })}
            />
          </div>
        {/if}
      </div>
    </DropdownContextMenu.Area>
    <PostPreviewDropdownActions
      onResolve={openResolveDialog}
      currentActivityId={post.feedEvent?.activitySortPath ?? null}
      {post}
      {teamSlug}
      onDelete={() => (deleteDialogOpen = true)}
      onUpdateDecision={() => (updateDecisionDialogOpen = true)}
      onExecute={() => openExecuteDialog({ source: "dropdown" })}
      onEdit={isOwnPost ? handleEdit : undefined}
    />
  </DropdownContextMenu.Root>

  <Separator />

  <AppConversationNotice {post} />

  <div class="-mb-2 flex min-h-8 items-center gap-3">
    <p class="text-lg font-semibold">{m.circles_post_activity_heading()}</p>

    <ReplyCounter {post} />

    {#if presence.viewerCount > 0}
      <HereIndicator count={presence.viewerCount} />
    {/if}
  </div>

  {#if startCovered}
    <div aria-hidden="true" data-virtual-edge-cover="start" class="absolute inset-0"></div>
  {/if}
</article>

<ZeroVirtualList
  bind:controller
  getScrollElement={() => appShell.mainContent}
  historyKey={`post-${post.id}`}
  permalinkID={permalink.id}
  listDir="forward"
  listContextParams={{ postId: post.id }}
  getSingleQuery={({ id }) => ({
    query: queries.events.conversationEventByRowKey({
      postId: post.id,
      teamId: post.teamId,
      rowKey: id,
    }),
    options: { ttl: "1m" },
  })}
  toStartRow={(row) => ({ id: row.id, sortPath: row.sortPath })}
  getPageQuery={({ limit, start, dir, inclusive }) => ({
    query: getConversationEventPageQuery({
      limit,
      start,
      dir,
      inclusive,
      postId: post.id,
      teamId: post.teamId,
    }),
    options: { ttl: "1m" },
  })}
  getRowKey={(row) => row.replyId ?? row.id}
  compareRows={compareEvents}
  pageSize={CONVERSATION_EVENTS_PAGE_SIZE}
  itemSize={200}
  overscan={replyOverscan}
  viewportInsetTop={Math.max(pane.viewportInsets.top, pinnedHeader.viewportInset)}
  viewportInsetBottom={composerViewportInsetHeight}
  class="mx-auto max-w-screen-xl"
>
  {#snippet children(event, _index, previousEvent, nextEvent)}
    <ConversationEventRow
      {event}
      {previousEvent}
      {nextEvent}
      teamId={post.teamId}
      {teamSlug}
      selectedThreadId={threadComposer.floatingTargetId}
    />
  {/snippet}
  {#snippet permalinkNotFound()}
    <p class="p-8 text-center text-muted-foreground">{m.circles_post_reply_not_found()}</p>
  {/snippet}

  {#snippet listSkeleton()}
    {#if post.eventCount > 0}
      <ReplySkeleton />
      <ReplySkeleton />
      <ReplySkeleton />
    {/if}
  {/snippet}

  {#snippet edgeIndicator()}
    <LoaderCircle class="size-5 animate-spin text-muted-foreground" />
  {/snippet}
</ZeroVirtualList>

<CreateNewPostReply
  loadedTarget={controller?.loadedRows.find((row) => row.replyId === threadComposer.floatingTargetId)}
  {post}
  {pane}
  bind:ref={composerRef}
  bind:height={composerHeight}
  bind:viewportInsetHeight={composerViewportInsetHeight}
  onCreated={(id, targetId) => {
    composerHeight = composerRef?.offsetHeight ?? composerHeight;
    follow.created(id, targetId);
  }}
  onNavigateTarget={follow.resume}
  onEditLastReply={editLastOwnReply}
>
  {#snippet navigation()}
    <UnreadReplies {unread} postId={post.id} teamId={post.teamId} {controller} />
  {/snippet}
</CreateNewPostReply>
<div aria-hidden="true" style:height="{composerHeight}px"></div>
