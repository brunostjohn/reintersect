<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { CirclePost } from "$lib/components/teams/types";
  import Gavel from "@lucide/svelte/icons/gavel";
  import AppChip from "@reintersect/connect-svelte/components/AppChip";
  import ExternalAuthorSubtitle from "@reintersect/connect-svelte/components/ExternalAuthorSubtitle";
  import { m } from "@reintersect/copy/messages";
  import { decisionSummaryDocument } from "@reintersect/decisions";
  import { conversationHasByline } from "@reintersect/effect/clientUtils";
  import { conversationPath } from "@reintersect/effect/schema";
  import {
    conversationTitleContent,
    MaybeStaticContent,
    READ_ONLY_RICH_TEXT_CONFIG,
    READ_ONLY_TITLE_CONFIG,
    setRichContentInteractive,
  } from "@reintersect/tiptap-svelte";
  import { FEED_CARD_IMAGE_COLUMN } from "@reintersect/tiptap-svelte/imageColumns";
  import {
    Badge,
    cn,
    DropdownContextMenu,
    Separator,
    Timestamp,
    useIsPhone,
  } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { postCounts } from "@reintersect/zero/helpers";
  import { useResizeObserver } from "runed";
  import CallsCountChip from "$lib/components/calls/CallsCountChip.svelte";
  import LiveCallPill from "$lib/components/calls/LiveCallPill.svelte";
  import ScheduleCallDialog from "$lib/components/calls/ScheduleCallDialog.svelte";
  import { useCircleConnection } from "$lib/components/connect/circleConnection.svelte";
  import { provideCircleWritable } from "$lib/components/connect/circleWritable.svelte";
  import { ActorAvatar, IdentityName } from "$lib/components/identity";
  import PublicLinkDialog from "$lib/components/publicLinks/PublicLinkDialog.svelte";
  import PostReactionList from "$lib/components/reactions/PostReactionList.svelte";
  import { HereIndicator } from "$lib/components/teams";
  import DeletePostDialog from "$lib/components/teams/DeletePostDialog.svelte";
  import HighCommenters from "$lib/components/teams/HighCommenters.svelte";
  import MessageBoardPostActions from "$lib/components/teams/MessageBoardPostActions.svelte";
  import PostActionsDropdown from "$lib/components/teams/PostActionsDropdown.svelte";
  import PostPreviewDropdownActions from "$lib/components/teams/PostPreviewDropdownActions.svelte";
  import PostPreviewSubscriptionIndicator from "$lib/components/teams/PostPreviewSubscriptionIndicator.svelte";
  import {
    PREVIEW_VIDEO_MAX_HEIGHT_PX,
    postPreviewContent,
  } from "$lib/components/teams/postPreviewContent";
  import { AgentRunsChip } from "$lib/components/teams/postView/agentRuns";
  import ExecuteConversationDialog from "$lib/components/teams/postView/ExecuteConversationDialog.svelte";
  import { postPublicLinkSource } from "$lib/components/teams/postView/PostPublicLink.svelte";
  import UpdateDecisionDialog from "$lib/components/teams/UpdateDecisionDialog.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { usePostPresence, useRowInteractive, useStartPostDecision } from "$lib/hooks";
  import { actorIdentity } from "$lib/identity/actorIdentity";
  import { usePostPrefetch } from "$lib/prefetches/usePostPrefetch.svelte";
  import { INTENT_PREFETCH_TTL, usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";
  import { shouldOpenRichContentContextMenu } from "$lib/richContentContextMenu";
  import { useCircleActivityVisitContext } from "$lib/stores/circleActivityVisit.svelte";

  interface Props {
    currentActivityId: string | null;
    lastLookActivityId: string | null | undefined;
    feedEventId: string;
    post: CirclePost;
    teamSlug: string;
    fetchNextPage?: () => void;
    expandComments?: boolean;
  }

  const {
    feedEventId,
    currentActivityId,
    lastLookActivityId,
    post,
    teamSlug,
    fetchNextPage = () => {},
    expandComments = false,
  }: Props = $props();

  const activityVisit = useCircleActivityVisitContext();
  const author = $derived(actorIdentity(post.author, { fallbackId: post.authorId, teamSlug }));
  const byline = $derived(conversationHasByline(author.kind));
  const replies = $derived(postCounts(post).commentCount);
  const titleContent = $derived(conversationTitleContent(post, m.common_labels_untitled_post()));
  const decision = $derived(post.currentDecision);
  const decisionSummary = $derived(
    decisionSummaryDocument(decision?.document as JSONContent | undefined),
  );
  const latestAmbientActivityId = $derived(post.activity?.[0]?.id);
  const ambientActivityLabel = $derived.by(() => {
    if (post.subscribers?.hasUnreadActivity) return m.common_labels_new_activity();
    if (
      lastLookActivityId === undefined ||
      latestAmbientActivityId === undefined ||
      (lastLookActivityId !== null && latestAmbientActivityId <= lastLookActivityId) ||
      activityVisit.hasOpenedActivity(post.id, latestAmbientActivityId)
    ) {
      return null;
    }

    return latestAmbientActivityId === feedEventId
      ? m.circles_post_preview_new_post()
      : m.common_labels_new_activity();
  });

  const openPost = () => {
    activityVisit.openPost({
      circleSlug: teamSlug,
      postId: post.id,
      throughActivityId: currentActivityId,
    });
  };

  let contentContainer = $state<HTMLDivElement | null>(null);
  const interactive = useRowInteractive(() => contentContainer);
  const circleConnection = useCircleConnection(() => post.teamId);
  provideCircleWritable(() => circleConnection.writable);
  const entryIntent = usePrefetchIntent();
  usePostPrefetch(() => ({
    active: interactive.ready || entryIntent.active,
    postId: post.id,
    teamId: post.teamId,
    includeAgentRuns: true,
    includeEntryData: entryIntent.active,
    ttl: INTENT_PREFETCH_TTL,
  }));
  setRichContentInteractive(() => interactive.ready);

  const presence = usePostPresence(() => (interactive.ready ? post.id : null));

  let settledViewerCount = $state(0);
  $effect(() => {
    if (interactive.ready) settledViewerCount = presence.viewerCount;
  });
  const viewerCount = $derived(interactive.ready ? presence.viewerCount : settledViewerCount);

  const isPhone = useIsPhone();
  const previewContent = $derived(postPreviewContent(post.content as JSONContent, isPhone.current));
  let tiptapOverflowing = $state(false);
  let dropdownOpen = $state(false);
  let contextMenuOpen = $state(false);
  let deleteDialogOpen = $state(false);
  let updateDecisionDialogOpen = $state(false);
  let executeDialogOpen = $state(false);
  let scheduleCallOpen = $state(false);
  let publicLinkOpen = $state(false);
  const circleQuery = useZeroQuery(() =>
    executeDialogOpen ? queries.circles.findBySlug({ teamSlug }) : undefined,
  );
  const executeCircle = $derived(
    circleQuery.current
      ? { emoji: circleQuery.current.emoji, name: circleQuery.current.name }
      : null,
  );
  const executeCount = $derived(post.memberAgentConversations?.length ?? 0);

  const startDecision = useStartPostDecision();

  const handleUpdateDecision = (resolutionNote?: JSONContent) =>
    startDecision({
      postId: post.id,
      teamId: post.teamId,
      source: "update_dialog",
      isUpdate: true,
      mode: "resolve",
      resolutionNote,
    });

  useResizeObserver(
    () => contentContainer,
    ([entry]) => {
      if (!entry) return;

      const tiptapElement = contentContainer?.children[0] as HTMLDivElement | null;
      if (!tiptapElement) return;

      if (tiptapElement.scrollHeight > entry.contentRect.height) {
        tiptapOverflowing = true;
        return;
      }

      tiptapOverflowing = false;
    },
  );
</script>

<a
  href={conversationPath({ postId: post.id, teamSlug })}
  class="contents"
  onclick={openPost}
  {@attach entryIntent.attach}
>
  <DropdownContextMenu.Root bind:dropdownOpen bind:contextMenuOpen exclusive>
    <DropdownContextMenu.Area shouldOpen={shouldOpenRichContentContextMenu} class="py-2">
      <div
        class="overflow-hidden rounded-xl border border-muted-foreground border-opacity-[20%] transition-all hover:border-opacity-30"
        data-permalink-ring=""
        class:border-muted-foreground={!expandComments}
        class:border-opacity-30={!expandComments}
        class:hover:border-muted-foreground={!expandComments}
      >
        <div class="mb-4 flex items-center gap-2 p-4 pb-0 sm:p-6 sm:pb-0">
          {#if byline}
            <ActorAvatar
              identity={author}
              sizes="(min-width: 640px) 40px, 36px"
              class="size-9 sm:size-10"
            />
            <div class="flex min-w-0 flex-col gap-1">
              <p class="truncate text-sm leading-none tracking-tighter sm:text-base">
                {#if author.kind === "app"}
                  <span class="inline-flex items-center gap-1.5">{author.name}<AppChip /></span>
                {:else}
                  <IdentityName
                    name={author.name
                      ? m.circles_post_preview_posted({ name: author.name })
                      : undefined}
                  />
                {/if}
              </p>
              {#if author.kind === "external" && author.workspaceName !== null}
                <ExternalAuthorSubtitle
                  workspaceName={author.workspaceName}
                  peerKind={author.peerKind}
                  variant="subtitle"
                  class="tracking-tighter"
                />
              {:else if author.subtitle}
                <p class="text-xs leading-none tracking-tighter text-muted-foreground">
                  {author.subtitle}
                </p>
              {/if}
            </div>
          {/if}
          <div class="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
            {#if ambientActivityLabel}
              <Badge variant="secondary" class="rounded-full font-medium">
                {ambientActivityLabel}
              </Badge>
            {/if}
            {#if decision}
              <Badge variant="secondary" class="select-none gap-1.5 rounded-full font-medium">
                <Gavel class="size-3 text-muted-foreground" />
                <span class="sr-only sm:not-sr-only">{m.circles_post_preview_resolved()}</span>
              </Badge>
            {/if}
            <LiveCallPill postId={post.id} />
            <CallsCountChip postId={post.id} />
            <Timestamp
              time={post.createdAt}
              live={interactive.ready}
              class="hidden sm:inline-flex"
            />
            <PostPreviewSubscriptionIndicator
              postId={post.id}
              subscriber={post.subscribers ?? null}
              live={interactive.ready}
            />
            <PostActionsDropdown postId={post.id} {teamSlug} live={interactive.ready} />
          </div>
        </div>

        <MaybeStaticContent
          content={titleContent}
          memoKey={`${post.id}:title:${post.updatedAt}:${post.aiGeneratedTitle ?? ""}`}
          type="title"
          config={READ_ONLY_TITLE_CONFIG}
          class="mb-2 px-4 text-xl font-semibold tracking-tight sm:px-6 sm:text-2xl"
        />
        <div
          class={cn("relative mb-6 max-h-[150px] overflow-hidden", {
            "after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:h-[100px] after:bg-gradient-to-b after:from-transparent after:to-card after:content-['']":
              tiptapOverflowing,
          })}
          style:--video-max-h="{PREVIEW_VIDEO_MAX_HEIGHT_PX}px"
          bind:this={contentContainer}
        >
          {#if decision}
            <div class="pointer-events-none relative px-4 pt-3 sm:px-6">
              <div class="flex items-center gap-2 text-muted-foreground">
                <Gavel class="size-3.5" />
                <p class="text-[11px] font-semibold uppercase tracking-[0.08em]">
                  {m.common_labels_decision()}
                </p>
              </div>
              <p
                class="mt-1.5 text-[14px] font-semibold leading-snug text-foreground [text-wrap:pretty]"
              >
                {decision.titleText}
              </p>
              {#if decisionSummary}
                <MaybeStaticContent
                  content={decisionSummary}
                  memoKey={`${decision.id}:${decision.updatedAt}:summary`}
                  type="decisions"
                  config={READ_ONLY_RICH_TEXT_CONFIG}
                  class="mt-1 text-[13px] leading-relaxed text-muted-foreground [text-wrap:pretty]"
                />
              {/if}
            </div>
          {:else}
            <MaybeStaticContent
              content={previewContent as JSONContent}
              memoKey={`${post.id}:${post.updatedAt}:${isPhone.current}`}
              type="posts"
              config={READ_ONLY_RICH_TEXT_CONFIG}
              imageColumn={FEED_CARD_IMAGE_COLUMN}
              videoPresentation="poster"
              class="pointer-events-none relative overflow-hidden px-4 text-base sm:px-6"
            />
          {/if}
        </div>

        <div
          class="relative flex min-h-8 select-none flex-wrap items-center gap-0 px-4 sm:px-6"
          class:mb-6={!expandComments}
        >
          <div class="flex items-center gap-2">
            {#if replies > 0}
              <HighCommenters {post} />
            {/if}
            {#if viewerCount > 0}
              <HereIndicator count={viewerCount} class="text-xs" />
            {/if}
            {#if executeCount > 0}
              <AgentRunsChip count={executeCount} class="text-xs" />
            {/if}
          </div>
          {#if post.reactions.length > 0 && (replies > 0 || viewerCount > 0 || executeCount > 0)}
            <Separator orientation="vertical" class="mx-2 h-4" />
          {/if}

          {#if post.reactions.length > 0}
            <PostReactionList {post} live={interactive.ready} />
          {/if}
          <MessageBoardPostActions {post} {teamSlug} hideReply live={interactive.ready} />
        </div>
      </div>
    </DropdownContextMenu.Area>
    {#if dropdownOpen || contextMenuOpen}
      <PostPreviewDropdownActions
        {currentActivityId}
        hasAmbientActivity={ambientActivityLabel !== null}
        {post}
        {teamSlug}
        onDelete={() => (deleteDialogOpen = true)}
        onMarkRead={openPost}
        onUpdateDecision={() => (updateDecisionDialogOpen = true)}
        onExecute={() => (executeDialogOpen = true)}
        onScheduleCall={() => (scheduleCallOpen = true)}
        onSharePublicly={() => (publicLinkOpen = true)}
      />
    {/if}
  </DropdownContextMenu.Root>

  {#if deleteDialogOpen}
    <DeletePostDialog
      bind:open={deleteDialogOpen}
      postId={post.id}
      {teamSlug}
      authorId={post.authorId}
      authorName={author.name}
      authorKind={author.kind}
    />
  {/if}

  {#if updateDecisionDialogOpen}
    <UpdateDecisionDialog bind:open={updateDecisionDialogOpen} onConfirm={handleUpdateDecision} />
  {/if}

  {#if scheduleCallOpen}
    <ScheduleCallDialog
      bind:open={scheduleCallOpen}
      postId={post.id}
      teamId={post.teamId}
      {teamSlug}
    />
  {/if}

  {#if executeDialogOpen}
    <ExecuteConversationDialog
      bind:open={executeDialogOpen}
      postId={post.id}
      teamId={post.teamId}
      circle={executeCircle}
      source="dropdown"
    />
  {/if}

  {#if publicLinkOpen}
    <PublicLinkDialog
      bind:open={publicLinkOpen}
      source={postPublicLinkSource(post)}
      entry="feed_menu"
    />
  {/if}
</a>
