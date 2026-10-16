<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { VideoReactionPickerArgs } from "@reintersect/ui/video-player";
  import type { JSONContent } from "@tiptap/core";
  import type { ExecuteSource } from "$lib/analytics/types";
  import type { ConversationListController } from "$lib/components/teams/postView/types";
  import { m } from "@reintersect/copy/messages";
  import { conversationHasByline } from "@reintersect/effect/clientUtils";
  import { NotificationKeys } from "@reintersect/effect/schema";
  import { getQuoteSources } from "@reintersect/tiptap/isomorphic";
  import {
    conversationTitleContent,
    MaybeStaticContent,
    provideDecisionContext,
    READ_ONLY_RICH_TEXT_CONFIG,
    READ_ONLY_TITLE_CONFIG,
  } from "@reintersect/tiptap-svelte";
  import { POST_IMAGE_COLUMN } from "@reintersect/tiptap-svelte/imageColumns";
  import { DropdownContextMenu, Separator, Timestamp } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { analytics } from "$lib/analytics";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { CallsBlock } from "$lib/components/calls/block";
  import { providePostCallsState } from "$lib/components/calls/postCallsState.svelte";
  import ScheduleCallDialog from "$lib/components/calls/ScheduleCallDialog.svelte";
  import PostImportOrigin from "$lib/components/chatArchive/PostImportOrigin.svelte";
  import BoardAppInvocations from "$lib/components/circleChat/apps/invocations/BoardAppInvocations.svelte";
  import { provideBoardAppInvocations } from "$lib/components/circleChat/apps/invocations/boardInvocationsContext.svelte";
  import { useCircleConnection } from "$lib/components/connect/circleConnection.svelte";
  import { provideCircleWritable } from "$lib/components/connect/circleWritable.svelte";
  import PostReactionList from "$lib/components/reactions/PostReactionList.svelte";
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
  import PostPublicLink from "$lib/components/teams/postView/PostPublicLink.svelte";
  import PostReplyDock from "$lib/components/teams/postView/PostReplyDock.svelte";
  import PostReplyList from "$lib/components/teams/postView/PostReplyList.svelte";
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
  import ResolveConversationDialog from "$lib/components/teams/postView/ResolveConversationDialog.svelte";
  import { provideReadMarkQueue } from "$lib/components/teams/postView/readMarkQueue.svelte";
  import { provideReplyComposerTarget } from "$lib/components/teams/postView/replyComposerTarget.svelte";
  import { PostResources } from "$lib/components/teams/postView/resources";
  import { provideThreadComposerState } from "$lib/components/teams/postView/threadComposerState.svelte";
  import UpdateDecisionDialog from "$lib/components/teams/UpdateDecisionDialog.svelte";
  import PostTextReactionSurfaces from "$lib/components/textReactions/PostTextReactionSurfaces.svelte";
  import TextReactionMarkers from "$lib/components/textReactions/TextReactionMarkers.svelte";
  import { usePostTextReactions } from "$lib/components/textReactions/usePostTextReactions.svelte";
  import EditedTimestamp from "$lib/components/ui/EditedTimestamp.svelte";
  import WorkspaceEmojiPicker from "$lib/components/ui/WorkspaceEmojiPicker.svelte";
  import { useZero } from "$lib/components/zero";
  import { reactionKeyForPick } from "$lib/customEmoji";
  import { useNotificationRead, usePermalinkHash, usePostPresence } from "$lib/hooks";
  import { useAssetDeepLink } from "$lib/hooks/useAssetDeepLink.svelte";
  import { actorIdentity, isOwnedBy } from "$lib/identity/actorIdentity";
  import { shouldOpenRichContentContextMenu } from "$lib/richContentContextMenu";
  import { useAppShellContext } from "$lib/stores/appShell.svelte";
  import { useAppStartupReady } from "$lib/stores/appStartup.svelte";
  import { editDrafts, postContentEditKey, postTitleEditKey } from "$lib/stores/editDrafts.svelte";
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

  const circleConnection = useCircleConnection(() => post.teamId);
  const connection = $derived(circleConnection.identity);
  const circleWritable = () => circleConnection.writable;
  provideCircleWritable(circleWritable);

  provideBoardAppInvocations(() => post.teamId);

  const threadComposer = provideThreadComposerState();
  provideQuoteComposer(threadComposer, () => post.id);
  const textReactions = usePostTextReactions(() => post);
  const decisions = providePostDecisionState(() => post, circleWritable);
  provideDecisionContext(() => ({ post, decision: decisions.decision }));
  providePostReferenceHost(() => post.id);
  const decisionPermalink = useDecisionPermalink(() => decisions.decision !== null);

  providePostVideo(() => post, videoReactionPicker);

  let controller = $state.raw<ConversationListController>();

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
      source.kind === "reply"
        ? client.preload(queries.citations.citedMessage({ ref: source.id }), { ttl: "2m" })
        : client.preload(queries.citations.citedSource({ kind: source.kind, ref: source.id }), {
            ttl: "2m",
          }),
    );
  });

  let composerViewportInsetHeight = $state(0);
  providePostUnread(() => ({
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

  const isOwnPost = $derived(isOwnedBy(post.authorId, auth.memberId));
  const canEditPost = $derived(isOwnPost && circleConnection.writable);
  const postAuthor = $derived(actorIdentity(post.author, { fallbackId: post.authorId, teamSlug }));
  const authorName = $derived(postAuthor.name);
  const byline = $derived(conversationHasByline(postAuthor.kind));
  const titleContent = $derived(conversationTitleContent(post, m.common_labels_untitled_post()));
  const presence = usePostPresence(() => post.id, { viewing: true });
  let resolveDialogOpen = $state(false);
  const openResolveDialog = () => {
    if (decisions.loading) return;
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
  let publicLink = $state<ReturnType<typeof PostPublicLink>>();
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

  const hasRows = $derived((controller?.total ?? 0) > 0);
  useAppStartupReady(
    () =>
      controller !== undefined &&
      (controller.error !== undefined ||
        controller.navigationFailed ||
        (!(controller.openingPending || controller.navigationPending) &&
          (hasRows || controller.complete))),
    "post.replies",
  );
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

<Header {post} {teamSlug} counterpart={connection?.counterpart} />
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
    counterpart={connection?.counterpart}
    viewerCount={presence.viewerCount}
    visible={pinnedHeader.visible}
    bounds={pane.bounds}
    bind:ref={floatingHeaderRef}
    onBackToTop={backToTop}
    onResolve={openResolveDialog}
    onDelete={() => (deleteDialogOpen = true)}
    onUpdateDecision={openResolveDialog}
    onExecute={() => openExecuteDialog({ source: "actions_bar" })}
    onEdit={canEditPost ? handleEdit : undefined}
    onSharePublicly={() => publicLink?.open()}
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
      authorKind={postAuthor.kind}
      redirectToCircleAfterDelete
    />
  {/if}

  <DropdownContextMenu.Root exclusive>
    <DropdownContextMenu.Area disabled={isEditing} shouldOpen={shouldOpenRichContentContextMenu}>
      <div class="flex flex-col gap-6">
        <div class="flex items-center justify-between">
          {#if byline}
            <Author {post} {teamSlug} />
          {/if}
          <div class="ml-auto flex items-center gap-2">
            <PostPublicLink bind:this={publicLink} {post} />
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
            teamId={post.teamId}
            external={post.team?.external === true}
            {titleEditKey}
            {contentEditKey}
          />
        {:else}
          <div bind:this={titleRef}>
            <MaybeStaticContent
              {...testIdProps("postTitle")}
              content={titleContent}
              memoKey={`${post.id}:title:${post.updatedAt}:${post.aiGeneratedTitle ?? ""}`}
              type="title"
              config={READ_ONLY_TITLE_CONFIG}
              class="text-2xl font-semibold tracking-tight sm:text-3xl"
            />
          </div>

          <div class="[&:not(:has(*))]:hidden" {@attach decisionPermalink.scroll}>
            <DecisionBlock {post} />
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

          <BoardAppInvocations target={{ kind: "post", id: post.id }} />
          <PostImportOrigin postId={post.id} {teamSlug} />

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
      onUpdateDecision={openResolveDialog}
      onExecute={() => openExecuteDialog({ source: "dropdown" })}
      onEdit={canEditPost ? handleEdit : undefined}
      onSharePublicly={() => publicLink?.open()}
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

<PostReplyList
  bind:controller
  {post}
  {teamSlug}
  permalinkID={permalink.id}
  selectedThreadId={threadComposer.floatingTargetId}
  viewportInsetTop={Math.max(pane.viewportInsets.top, pinnedHeader.viewportInset)}
  viewportInsetBottom={composerViewportInsetHeight}
/>

<PostReplyDock
  {post}
  {pane}
  {controller}
  {connection}
  bind:viewportInsetHeight={composerViewportInsetHeight}
/>
