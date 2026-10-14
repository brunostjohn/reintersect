<script lang="ts">
  import type { ConversationEvent } from "$lib/components/teams/postView/types";
  import { m } from "@reintersect/copy/messages";
  import {
    decodeUlidTime,
    sortPathDepth,
    sortPathRootId,
    subtreeRange,
  } from "@reintersect/database/ulid";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { conversationTitleLabel } from "@reintersect/tiptap-svelte";
  import { cn, HoverCard, Separator, Skeleton, useTimestamp } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { usePrefetch, useZero } from "@reintersect/zero-svelte";
  import { Match } from "effect";
  import { resolve } from "$app/paths";
  import { buildAvatarSrcset } from "$lib/attachments/imageSources";
  import CallEvent from "$lib/components/calls/timeline/CallEvent.svelte";
  import { IdentityName } from "$lib/components/identity";
  import AgentExecutionPreview from "$lib/components/teams/postView/AgentExecutionPreview.svelte";
  import PersonReference from "$lib/components/teams/postView/PersonReference.svelte";
  import PostReference from "$lib/components/teams/postView/PostReference.svelte";
  import Reply from "$lib/components/teams/postView/Reply.svelte";
  import ReplySkeleton from "$lib/components/teams/postView/ReplySkeleton.svelte";
  import ResolvedDecisionEvent from "$lib/components/teams/postView/ResolvedDecisionEvent.svelte";
  import Subreply from "$lib/components/teams/postView/Subreply.svelte";
  import ThreadFooter from "$lib/components/teams/postView/ThreadFooter.svelte";
  import { useThreadComposerState } from "$lib/components/teams/postView/threadComposerState.svelte";
  import { isFiledReply } from "$lib/components/teams/postView/types";
  import { useRowSync } from "$lib/components/zero";
  import { useRowInteractive } from "$lib/hooks";
  import { actorAvatarUrl, actorIdentity } from "$lib/identity/actorIdentity";
  import { useAgentNoun } from "$lib/preferences";
  import { usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";
  import { toolkitLogoUrl, wrapApollo } from "$lib/utils";

  type NeighbourEvent = Pick<ConversationEvent, "kind" | "sortPath">;

  interface Props {
    event: ConversationEvent;
    previousEvent?: NeighbourEvent | null | undefined;
    nextEvent?: NeighbourEvent | null | undefined;
    teamId: string;
    teamSlug: string;
    selectedThreadId?: string | null | undefined;
    formatTime?: (at: Date) => string;
    inset?: "thread" | "pane";
  }

  const {
    event,
    previousEvent,
    nextEvent,
    teamId,
    teamSlug,
    selectedThreadId = null,
    formatTime,
    inset = "thread",
  }: Props = $props();

  const composer = useThreadComposerState();
  const rowSync = useRowSync<ConversationEvent>();
  const agentNoun = useAgentNoun();
  const agentPreviewIntent = usePrefetchIntent();
  usePrefetch(() => ({
    queries:
      agentPreviewIntent.active && event.kind === "agentExecutionStarted" && event.agentConversation
        ? queries.ai.executionPreview({ id: event.agentConversation.id })
        : undefined,
    ttl: "1m",
  }));

  let blockElement = $state<HTMLElement | null>(null);
  const interactive = useRowInteractive(() => blockElement);
  let agentPreviewOpen = $state(false);

  const depth = $derived(sortPathDepth(event.sortPath));
  const isBlockStart = $derived(depth === 0);
  const isBlockEnd = $derived(
    nextEvent === undefined ||
      (nextEvent !== null && sortPathRootId(nextEvent.sortPath) !== sortPathRootId(event.sortPath)),
  );

  const rootReplyId = $derived.by(() => {
    if (event.kind !== "reply" || !event.reply) return null;
    if (depth === 0) return event.reply.id;
    return event.reply.repliesToId ?? event.reply.id;
  });
  const isSelectedThread = $derived(rootReplyId !== null && rootReplyId === selectedThreadId);

  const handleThreadReplyClick = () => {
    if (rootReplyId === null) return;
    composer.open(rootReplyId);
  };

  const handleDeleted = () => {
    if (rowSync === undefined) return;

    const { min, max } = subtreeRange(event.sortPath);
    const subtreeKeys = rowSync.rows
      .filter((row) => row.sortPath >= min && row.sortPath <= max)
      .map((row) => row.replyId ?? row.id);
    rowSync.remove([event.replyId ?? event.id, ...subtreeKeys]);
  };

  const mentionSource = $derived(
    event.kind === "postMentioned" ? (event.sourcePost ?? null) : null,
  );
  const mentionSourceTitle = $derived(
    mentionSource === null
      ? ""
      : conversationTitleLabel(mentionSource, m.common_labels_untitled_post()),
  );
  const z = useZero();
  const mentionActorName = $derived.by(() => {
    if (event.actorMemberId === null) return m.circles_former_member_sentence_start();
    if (event.actorMemberId === z.context?.memberId) return m.common_labels_you();

    return (
      event.actorMember?.user?.firstName ||
      userDisplayName(event.actorMember?.user, "") ||
      undefined
    );
  });
  const mentionTime = $derived(new Date(decodeUlidTime(event.id)));
  const mentionCompactTime = useTimestamp(() => ({
    time: mentionTime,
    live: interactive.ready,
    format: "compact",
  }));
  const mentionDateTime = useTimestamp(() => ({
    time: mentionTime,
    live: false,
    format: "date",
  }));
  const mentionTimeLabel = $derived.by(() => {
    if (formatTime) return formatTime(mentionTime);

    const compactTime = mentionCompactTime.time;
    if (compactTime === undefined) return "";
    if (compactTime === "now") return m.common_time_just_now();
    if (compactTime.endsWith("y")) return mentionDateTime.time ?? "";
    return m.circles_event_time_ago({ time: compactTime });
  });
  const mentionSourceComment = $derived.by(() => {
    if (event.kind !== "postMentioned") return null;
    const comment = event.sourceComment;
    if (!comment) return null;

    const author = actorIdentity(comment.author, { fallbackId: comment.authorId });

    return {
      id: comment.id,
      repliesToId: comment.repliesToId ?? null,
      content: comment.content,
      createdAt: comment.createdAt,
      authorId: comment.authorId,
      authorName: author.name,
      authorImageUrl: Match.value(author).pipe(
        Match.when({ kind: "member" }, (member) => wrapApollo(member.user?.image)),
        Match.when({ kind: "app" }, (app) => actorAvatarUrl(app.avatar, toolkitLogoUrl)),
        Match.when({ kind: "imported" }, (imported) =>
          actorAvatarUrl(imported.avatar, toolkitLogoUrl),
        ),
        Match.when({ kind: "external" }, (external) =>
          actorAvatarUrl(external.avatar, toolkitLogoUrl),
        ),
        Match.when({ kind: "agent" }, () => undefined),
        Match.exhaustive,
      ),
      authorImageSrcset:
        author.kind === "member"
          ? buildAvatarSrcset({
              image: author.user?.image,
              imageTransformedAt: author.user?.imageTransformedAt,
            })
          : undefined,
      authorKind: author.kind,
    };
  });
  const isDecisionEvent = (candidate: NeighbourEvent | null | undefined) =>
    candidate?.kind === "postResolved" || candidate?.kind === "postDecisionUpdated";

  const isCallEvent = (candidate: NeighbourEvent | null | undefined) =>
    candidate?.kind === "callStarted" ||
    candidate?.kind === "callEnded" ||
    candidate?.kind === "callMoved";

  const isActivityEvent = (candidate: NeighbourEvent | null | undefined) =>
    candidate?.kind === "postMentioned" ||
    candidate?.kind === "agentExecutionStarted" ||
    isDecisionEvent(candidate) ||
    isCallEvent(candidate);

  const linksToNextEvent = $derived(isActivityEvent(nextEvent));
  const linksToPreviousEvent = $derived(isActivityEvent(previousEvent));
</script>

{#snippet activityActor()}
  {#if event.actorMemberId !== null}
    <PersonReference
      memberId={event.actorMemberId}
      name={mentionActorName}
      user={event.actorMember?.user ?? null}
      class="shrink-0"
    />
  {:else}
    <span class="shrink-0"><IdentityName name={mentionActorName} /></span>
  {/if}
{/snippet}

{#snippet activityTimestamp()}
  <span
    class="inline-flex shrink-0 items-center gap-1 whitespace-nowrap tabular-nums"
    title={mentionTime.toLocaleString(undefined, { dateStyle: "full", timeStyle: "short" })}
  >
    <span>·</span>
    <span>{mentionTimeLabel}</span>
  </span>
{/snippet}

{#if isActivityEvent(event)}
  <div class="@container/reply w-full" bind:this={blockElement}>
    <div
      class={inset === "pane"
        ? "w-full px-4"
        : "mx-auto w-full max-w-screen-xl px-2 sm:px-6 lg:px-8 [@container_reply_(max-width:479px)]:px-3"}
    >
      <div
        class={cn(
          "relative flex items-center gap-1 py-2 text-[13px] leading-none text-muted-foreground",
          inset === "pane"
            ? "pl-11"
            : "pl-[17px] pr-3 sm:pl-[21px] sm:pr-4 [@container_reply_(max-width:479px)]:pl-[17px] [@container_reply_(max-width:479px)]:pr-3",
          isCallEvent(event) && "min-h-11",
        )}
      >
        {#if linksToNextEvent && inset === "thread"}
          <span
            class="absolute bottom-0 left-[24.5px] top-[calc(50%+10px)] w-px bg-border sm:left-[28.5px] [@container_reply_(max-width:479px)]:left-[24.5px]"
            aria-hidden="true"
          ></span>
        {/if}

        {#if linksToPreviousEvent && inset === "thread"}
          <span
            class="absolute left-[24.5px] top-0 h-[calc(50%-10px)] w-px bg-border sm:left-[28.5px] [@container_reply_(max-width:479px)]:left-[24.5px]"
            aria-hidden="true"
          ></span>
        {/if}

        {#if event.kind === "postMentioned"}
          {#if mentionSource !== null}
            <p class="flex min-w-0 items-center gap-1">
              {@render activityActor()}
              <span class="shrink-0">{m.circles_event_mentioned_in().trim()}</span>
              <PostReference
                postId={mentionSource.id}
                fallbackTitle={mentionSourceTitle}
                sourceComment={mentionSourceComment}
                class="min-w-0"
              />
            </p>
            {@render activityTimestamp()}
          {:else}
            <div
              class="flex items-center gap-2"
              role="status"
              aria-label={m.circles_event_loading_mention()}
            >
              <Skeleton class="size-5 shrink-0 rounded-full" />
              <Skeleton class="h-3 w-56 max-w-[60%]" />
            </div>
          {/if}
        {:else if isDecisionEvent(event)}
          <ResolvedDecisionEvent {event} {teamId} live={interactive.ready} {formatTime} />
        {:else if event.kind === "agentExecutionStarted"}
          <p class="flex min-w-0 items-center gap-1">
            {@render activityActor()}
            <span class="shrink-0">
              {m.circles_event_agent_execution_started()}
            </span>
            {#if event.agentConversation}
              {@const agentConversation = event.agentConversation}
              <HoverCard.Root bind:open={agentPreviewOpen} openDelay={700} closeDelay={120}>
                <HoverCard.Trigger>
                  {#snippet child({ props: rawTriggerProps })}
                    {@const { role: _role, ...triggerProps } = rawTriggerProps}
                    <a
                      {...triggerProps}
                      {@attach agentPreviewIntent.attach}
                      href={resolve(`/agents/${agentConversation.id}`)}
                      class="relative inline-flex min-w-0 border-0 bg-transparent p-0 text-inherit no-underline transition-colors hover:text-foreground focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                      aria-label={agentNoun.indefinite}
                      aria-haspopup="dialog"
                      aria-expanded={agentPreviewOpen}
                    >
                      {agentNoun.indefinite}
                    </a>
                  {/snippet}
                </HoverCard.Trigger>
                <HoverCard.Content
                  class="w-[440px] max-w-[calc(100vw-2rem)] rounded-xl border-card-foreground/15 bg-primary-foreground p-0 text-primary shadow-lg backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75"
                  align="start"
                  sideOffset={6}
                  role="dialog"
                  aria-label={m.circles_event_agent_preview_label({ nounTitle: agentNoun.title })}
                  collisionPadding={16}
                >
                  {#if agentPreviewOpen}
                    <AgentExecutionPreview conversationId={agentConversation.id} />
                  {/if}
                </HoverCard.Content>
              </HoverCard.Root>
            {:else}
              <span>{agentNoun.indefinite}</span>
            {/if}
          </p>
          {@render activityTimestamp()}
        {:else if isCallEvent(event)}
          <CallEvent {event} {teamSlug} live={interactive.ready} {formatTime} />
        {/if}
      </div>
    </div>
  </div>
{:else if event.kind === "reply" && event.reply && isFiledReply(event.reply)}
  <div class="@container/reply w-full" bind:this={blockElement}>
    <div
      class={cn(
        "mx-auto w-full max-w-screen-xl px-2 sm:px-6 lg:px-8 [@container_reply_(max-width:479px)]:px-3",
        isBlockStart && "pt-2 [@container_reply_(max-width:479px)]:pt-1.5",
        isBlockEnd && "pb-2 [@container_reply_(max-width:479px)]:pb-1.5",
      )}
    >
      <div
        class={cn(
          "relative mx-auto flex flex-col border-x [--thread-edge:color-mix(in_srgb,theme(colors.card.foreground)_15%,transparent)] [--thread-edge-strong:color-mix(in_srgb,theme(colors.card.foreground)_25%,transparent)] [--thread-rule:color-mix(in_srgb,theme(colors.card.foreground)_10%,transparent)]",
          isSelectedThread
            ? "bg-brand-500/[0.08] [--thread-surface:color-mix(in_srgb,theme(colors.brand.500)_8%,theme(colors.background))] dark:bg-brand-400/[0.08] dark:[--thread-surface:color-mix(in_srgb,theme(colors.brand.400)_8%,theme(colors.background))]"
            : "bg-muted/50 [--thread-surface:color-mix(in_srgb,theme(colors.muted.DEFAULT)_50%,theme(colors.background))]",
          isBlockStart && "rounded-t-3xl border-t",
          isBlockEnd && "rounded-b-3xl border-b",
        )}
        data-selected-thread={isSelectedThread}
        data-permalink-ring=""
      >
        {#if isSelectedThread}
          <div
            aria-hidden="true"
            class={cn(
              "pointer-events-none absolute -inset-x-px inset-y-0 rounded-[inherit] border-x border-zinc-500",
              isBlockStart && "-top-px border-t",
              isBlockEnd && "-bottom-px border-b",
            )}
          ></div>
        {/if}
        {#if depth === 0}
          <Reply reply={event.reply} {teamId} {teamSlug} onDeleted={handleDeleted} />
        {:else}
          <Separator />
          <Subreply
            reply={event.reply}
            onReplySelect={handleThreadReplyClick}
            {teamId}
            {teamSlug}
            onDeleted={handleDeleted}
          />
        {/if}

        {#if isBlockEnd}
          <ThreadFooter postId={event.rootPostId} {rootReplyId} live={interactive.ready} />
        {/if}
      </div>
    </div>
  </div>
{:else if event.kind === "reply"}
  <ReplySkeleton />
{/if}
