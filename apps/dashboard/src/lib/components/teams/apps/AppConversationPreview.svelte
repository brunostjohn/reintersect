<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { CirclePost } from "$lib/components/teams/types";
  import type { AppConversation } from "./types";
  import CircleCheck from "@lucide/svelte/icons/circle-check";
  import AppChip from "@reintersect/connect-svelte/components/AppChip";
  import { m } from "@reintersect/copy/messages";
  import { conversationPath } from "@reintersect/effect/schema";
  import {
    DESKTOP_REGIME,
    MaybeStaticContent,
    PHONE_REGIME,
    READ_ONLY_RICH_TEXT_CONFIG,
    READ_ONLY_TITLE_CONFIG,
    setRichContentInteractive,
    takeBlocksWithinHeight,
  } from "@reintersect/tiptap-svelte";
  import { FEED_CARD_IMAGE_COLUMN } from "@reintersect/tiptap-svelte/imageColumns";
  import { cn, DropdownContextMenu, Separator, Timestamp, useIsPhone } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { appActivityAt, postCounts } from "@reintersect/zero/helpers";
  import { useResizeObserver } from "runed";
  import { useCircleConnection } from "$lib/components/connect/circleConnection.svelte";
  import { provideCircleWritable } from "$lib/components/connect/circleWritable.svelte";
  import { ActorAvatar, IdentityName } from "$lib/components/identity";
  import PostReactionList from "$lib/components/reactions/PostReactionList.svelte";
  import DeletePostDialog from "$lib/components/teams/DeletePostDialog.svelte";
  import MessageBoardPostActions from "$lib/components/teams/MessageBoardPostActions.svelte";
  import PostActionsDropdown from "$lib/components/teams/PostActionsDropdown.svelte";
  import PostPreviewDropdownActions from "$lib/components/teams/PostPreviewDropdownActions.svelte";
  import PostPreviewSubscriptionIndicator from "$lib/components/teams/PostPreviewSubscriptionIndicator.svelte";
  import ExecuteConversationDialog from "$lib/components/teams/postView/ExecuteConversationDialog.svelte";
  import UpdateDecisionDialog from "$lib/components/teams/UpdateDecisionDialog.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { useRowInteractive, useStartPostDecision } from "$lib/hooks";
  import { actorIdentity } from "$lib/identity/actorIdentity";
  import { usePostPrefetchIntent } from "$lib/prefetches/usePostPrefetch.svelte";
  import { shouldOpenRichContentContextMenu } from "$lib/richContentContextMenu";
  import DiscussButton from "./DiscussButton.svelte";

  interface Props {
    conversation: AppConversation;
    teamSlug: string;
  }

  const { conversation, teamSlug }: Props = $props();

  const PREVIEW_HEIGHT_BUDGET_PX = 150;
  const prefetch = usePostPrefetchIntent(() => ({
    postId: conversation.id,
    teamId: conversation.teamId,
    includeAgentRuns: true,
  }));

  const identity = $derived(
    actorIdentity(conversation.author, { fallbackId: conversation.authorId, teamSlug }),
  );
  const updates = $derived(postCounts(conversation).commentCount);
  const post = $derived<CirclePost>({
    ...conversation,
    topCommenters: [],
    memberAgentConversations: [],
    connectReplica: undefined,
  });

  let contentContainer = $state<HTMLDivElement | null>(null);
  const interactive = useRowInteractive(() => contentContainer);
  const circleConnection = useCircleConnection(() => conversation.teamId);
  provideCircleWritable(() => circleConnection.writable);
  setRichContentInteractive(() => interactive.ready);

  const isPhone = useIsPhone();
  const previewContent = $derived(
    takeBlocksWithinHeight(
      conversation.content as unknown as JSONContent,
      PREVIEW_HEIGHT_BUDGET_PX,
      isPhone.current ? PHONE_REGIME : DESKTOP_REGIME,
    ),
  );
  let tiptapOverflowing = $state(false);
  let dropdownOpen = $state(false);
  let contextMenuOpen = $state(false);
  let deleteDialogOpen = $state(false);
  let updateDecisionDialogOpen = $state(false);
  let executeDialogOpen = $state(false);
  const circleQuery = useZeroQuery(() =>
    executeDialogOpen ? queries.circles.findBySlug({ teamSlug }) : undefined,
  );
  const executeCircle = $derived(
    circleQuery.current
      ? { emoji: circleQuery.current.emoji, name: circleQuery.current.name }
      : null,
  );

  const startDecision = useStartPostDecision();

  const handleUpdateDecision = (resolutionNote?: JSONContent) =>
    startDecision({
      postId: conversation.id,
      teamId: conversation.teamId,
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
  href={conversationPath({ postId: conversation.id, teamSlug })}
  class="contents"
  {@attach prefetch.intent}
>
  <DropdownContextMenu.Root bind:dropdownOpen bind:contextMenuOpen exclusive>
    <DropdownContextMenu.Area shouldOpen={shouldOpenRichContentContextMenu} class="py-2">
      <div
        class="group overflow-hidden rounded-xl border border-muted-foreground border-opacity-[20%] border-opacity-30 transition-all hover:border-muted-foreground hover:border-opacity-30"
        data-permalink-ring=""
      >
        <div class="mb-4 flex items-center gap-2 p-4 pb-0 sm:p-6 sm:pb-0">
          <ActorAvatar {identity} sizes="(min-width: 640px) 40px, 36px" class="size-9 sm:size-10" />
          <div class="flex min-w-0 flex-col gap-1">
            <p class="truncate text-sm leading-none tracking-tighter sm:text-base">
              {#if identity.kind === "app"}
                <span class="inline-flex items-center gap-1.5">{identity.name}<AppChip /></span>
              {:else}
                <IdentityName name={identity.name} />
              {/if}
            </p>
            {#if identity.subtitle}
              <p class="text-xs leading-none tracking-tighter text-muted-foreground">
                {identity.subtitle}
              </p>
            {/if}
          </div>
          <div class="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
            <Timestamp
              time={appActivityAt(conversation) ?? conversation.createdAt}
              live={interactive.ready}
              class="hidden sm:inline-flex"
            />
            <PostPreviewSubscriptionIndicator
              postId={conversation.id}
              subscriber={conversation.subscribers ?? null}
              live={interactive.ready}
            />
            <PostActionsDropdown postId={conversation.id} {teamSlug} live={interactive.ready} />
          </div>
        </div>

        <MaybeStaticContent
          content={conversation.title as unknown as JSONContent}
          memoKey={`${conversation.id}:title:${conversation.updatedAt}`}
          type="title"
          config={READ_ONLY_TITLE_CONFIG}
          class="mb-2 px-4 text-xl font-semibold tracking-tight sm:px-6 sm:text-2xl"
        />
        <div
          class={cn("relative mb-6 max-h-[150px] overflow-hidden", {
            "after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:h-[100px] after:bg-gradient-to-b after:from-transparent after:to-card after:content-['']":
              tiptapOverflowing,
          })}
          bind:this={contentContainer}
        >
          <MaybeStaticContent
            content={previewContent as JSONContent}
            memoKey={`${conversation.id}:${conversation.updatedAt}:${isPhone.current}`}
            type="posts"
            config={READ_ONLY_RICH_TEXT_CONFIG}
            imageColumn={FEED_CARD_IMAGE_COLUMN}
            class="pointer-events-none relative overflow-hidden px-4 text-base sm:px-6"
          />
        </div>

        <div
          class="relative mb-6 flex min-h-8 select-none flex-wrap items-center gap-0 px-4 sm:px-6"
        >
          <div class="flex items-center gap-2">
            {#if updates > 0}
              <span class="text-[13px] tabular-nums text-muted-foreground">
                {m.circles_apps_preview_updates({ count: updates })}
              </span>
            {/if}
          </div>
          {#if conversation.reactions.length > 0 && updates > 0}
            <Separator orientation="vertical" class="mx-2 h-4" />
          {/if}

          {#if conversation.reactions.length > 0}
            <PostReactionList post={conversation} live={interactive.ready} />
          {/if}
          <MessageBoardPostActions {post} {teamSlug} hideReply live={interactive.ready} />
          {#if conversation.promotedAt === null}
            <DiscussButton postId={conversation.id} class="ml-auto" />
          {:else}
            <span
              class="ml-auto inline-flex items-center gap-1.5 text-[13px] text-muted-foreground"
            >
              <CircleCheck class="size-3.5" aria-hidden="true" />{m.circles_apps_preview_moved()}
            </span>
          {/if}
        </div>
      </div>
    </DropdownContextMenu.Area>
    {#if dropdownOpen || contextMenuOpen}
      <PostPreviewDropdownActions
        currentActivityId={null}
        {post}
        {teamSlug}
        onDelete={() => (deleteDialogOpen = true)}
        onUpdateDecision={() => (updateDecisionDialogOpen = true)}
        onExecute={() => (executeDialogOpen = true)}
      />
    {/if}
  </DropdownContextMenu.Root>

  {#if deleteDialogOpen}
    <DeletePostDialog
      bind:open={deleteDialogOpen}
      postId={conversation.id}
      {teamSlug}
      authorId={conversation.authorId}
      authorName={identity.name}
    />
  {/if}

  {#if updateDecisionDialogOpen}
    <UpdateDecisionDialog bind:open={updateDecisionDialogOpen} onConfirm={handleUpdateDecision} />
  {/if}

  {#if executeDialogOpen}
    <ExecuteConversationDialog
      bind:open={executeDialogOpen}
      postId={conversation.id}
      teamId={conversation.teamId}
      circle={executeCircle}
      source="dropdown"
    />
  {/if}
</a>
