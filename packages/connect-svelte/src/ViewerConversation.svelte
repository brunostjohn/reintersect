<script lang="ts">
  import type { ConnectChatProvider } from "@reintersect/effect/schema/connect";
  import type { VideoMomentSearch } from "@reintersect/effect/schema/videoMoments";
  import type {
    ViewConversation,
    ViewerHashTarget,
    ViewerListTarget,
    ViewerPagesQuery,
    ViewerQueryFailure,
    ViewReplyPage,
  } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { useVideoPlayerRegistry } from "@reintersect/tiptap-svelte/adapters";
  import { POST_IMAGE_COLUMN } from "@reintersect/tiptap-svelte/imageColumns";
  import Separator from "@reintersect/ui/components/Separator";
  import Skeleton from "@reintersect/ui/components/Skeleton";
  import { untrack } from "svelte";
  import ViewerAvatar from "./ViewerAvatar.svelte";
  import ViewerCallsBlock from "./ViewerCallsBlock.svelte";
  import ViewerChatLines from "./ViewerChatLines.svelte";
  import ViewerComposerSlot from "./ViewerComposerSlot.svelte";
  import ViewerContent from "./ViewerContent.svelte";
  import ViewerConversationSkeleton from "./ViewerConversationSkeleton.svelte";
  import ViewerDecision from "./ViewerDecision.svelte";
  import ViewerError from "./ViewerError.svelte";
  import ViewerFaceStack from "./ViewerFaceStack.svelte";
  import ViewerPostAuthor from "./ViewerPostAuthor.svelte";
  import ViewerReactions from "./ViewerReactions.svelte";
  import ViewerReplyRow from "./ViewerReplyRow.svelte";
  import ViewerVirtualList from "./ViewerVirtualList.svelte";
  import { useViewerContent } from "./viewerContentStore.svelte";
  import { anchorMissing, replyRowId, replyRun } from "./viewerPages";
  import { scrollPageToTop } from "./viewerScroller";

  interface Props {
    conversation: ViewConversation | undefined;
    failure: ViewerQueryFailure | null;
    replies: ViewerPagesQuery<ViewReplyPage> | null;
    composer?: boolean;
    target: ViewerHashTarget | null;
    chatProvider: ConnectChatProvider | null;
    archived: boolean;
    videoMoment?: VideoMomentSearch | null;
    onVideoMomentSeek?: () => void;
    onRetry: () => void;
  }

  const {
    conversation,
    failure,
    replies,
    composer = true,
    target,
    chatProvider,
    archived,
    videoMoment = null,
    onVideoMomentSeek,
    onRetry,
  }: Props = $props();

  const PARTICIPANT_STACK = 3;
  const REPLY_ESTIMATE_PX = 180;
  const SKELETON_THREADS = [0, 1];

  const activityId = $props.id();
  const players = useVideoPlayerRegistry();
  const viewer = useViewerContent();

  const targetReplyId = $derived(target?.kind === "reply" ? target.replyId : null);
  const listTarget = $derived<ViewerListTarget | null>(
    targetReplyId === null ? null : { key: targetReplyId, placement: "center" },
  );
  const run = $derived(replies?.data === undefined ? undefined : replyRun(replies.data.pages));
  const targetMissing = $derived(
    replies?.data !== undefined && anchorMissing(replies.data.pages, targetReplyId),
  );
  const composerVisible = $derived(
    composer && !archived && (run === undefined ? conversation?.replyCount === 0 : run.provenEnd),
  );

  $effect(() => {
    const moment = videoMoment;
    if (players === undefined || moment === null) return;

    untrack(() => {
      players.requestSeek(moment.fileUploadId, moment.timeMs);
      onVideoMomentSeek?.();
    });
  });
</script>

{#snippet replySkeleton()}
  <div class="flex flex-col gap-4" aria-hidden="true">
    {#each SKELETON_THREADS as thread (thread)}
      <div class="flex flex-col gap-3 rounded-3xl border border-border bg-muted/50 p-4">
        <div class="flex items-center gap-2">
          <Skeleton class="size-6 rounded-full" />
          <Skeleton class="h-3.5 w-28" />
        </div>
        <Skeleton class="h-4 w-11/12" />
        <Skeleton class="h-4 w-2/3" />
      </div>
    {/each}
  </div>
{/snippet}

{#snippet activity(conversation: ViewConversation, replies: ViewerPagesQuery<ViewReplyPage>)}
  <section class="flex flex-col gap-4" aria-labelledby={activityId}>
    <div class="flex min-h-8 flex-wrap items-center gap-x-3 gap-y-1">
      <h2 id={activityId} class="text-lg font-semibold">
        {m.connect_viewer_activity()}
      </h2>
      {#if conversation.replyCount > 0}
        <div class="flex items-center gap-1.5 pl-1">
          <ViewerFaceStack
            faces={conversation.participants}
            keyOf={({ id }) => id}
            size="xs"
            limit={PARTICIPANT_STACK}
          >
            {#snippet face(participant, slot)}
              <ViewerAvatar author={participant} sizes={slot.sizes} class={slot.class} />
            {/snippet}
          </ViewerFaceStack>
          <p class="text-sm text-muted-foreground">
            {m.connect_viewer_reply_count({ count: conversation.replyCount })}
          </p>
        </div>
      {/if}
    </div>
    {#if targetMissing}
      <p class="py-2 text-sm text-muted-foreground" data-testid="connect-viewer-reply-missing">
        {m.circles_post_reply_not_found()}
      </p>
    {/if}
    {#if run !== undefined && run.rows.length > 0}
      <ViewerVirtualList
        {run}
        paging={replies}
        keyOf={({ id }) => id}
        idOf={replyRowId}
        estimateSize={REPLY_ESTIMATE_PX}
        target={listTarget}
        skeleton={replySkeleton}
      >
        {#snippet row(reply, previous, next)}
          <ViewerReplyRow row={reply} {previous} {next} conversationTitle={conversation.title} />
        {/snippet}
      </ViewerVirtualList>
    {:else if run === undefined && replies.isError}
      <ViewerError
        line={m.connect_viewer_conversation_load_failed()}
        onRetry={() => void replies.refetch()}
      />
    {:else if run === undefined && conversation.replyCount > 0}
      <div aria-busy="true" data-testid="connect-viewer-replies-loading">
        {@render replySkeleton()}
      </div>
    {/if}
    {#if composerVisible}
      <ViewerComposerSlot provider={chatProvider} />
    {/if}
  </section>
{/snippet}

{#snippet body(conversation: ViewConversation)}
  <div class="flex flex-col gap-6">
    <ViewerPostAuthor
      author={conversation.author}
      createdAt={conversation.createdAt}
      editedAt={conversation.editedAt}
    />
    <h1 class="text-balance text-2xl font-semibold tracking-tight sm:text-3xl">
      {conversation.title}
    </h1>
    {#if conversation.decision !== null}
      <ViewerDecision decision={conversation.decision} />
    {/if}
    <ViewerContent
      itemId={conversation.id}
      content={conversation.content}
      fileIds={conversation.fileIds}
      memoKey={`connect-view:${conversation.id}:${conversation.editedAt ?? conversation.createdAt}`}
      type="posts"
      imageColumn={POST_IMAGE_COLUMN}
      class="post-body-content text-base"
    />
    <ViewerChatLines itemId={conversation.id} class="-mt-3" />
    <ViewerCallsBlock callIds={conversation.callIds} />
    <ViewerReactions reactions={conversation.reactions} />
  </div>

  {#if replies !== null}
    <Separator class="my-6" />

    {@render activity(conversation, replies)}
  {/if}
{/snippet}

<article
  class="flex flex-col"
  data-testid="connect-viewer-conversation"
  {@attach target === null && scrollPageToTop}
>
  {#if conversation}
    <svelte:boundary onerror={(error) => viewer?.reportError(error)}>
      {@render body(conversation)}

      {#snippet failed(_: unknown, reset: () => void)}
        <ViewerError
          line={m.connect_viewer_conversation_render_failed()}
          onRetry={() => {
            reset();
            onRetry();
          }}
        />
      {/snippet}
    </svelte:boundary>
  {:else if failure === "missing"}
    <p class="py-10 text-center text-sm text-muted-foreground">
      {m.connect_viewer_conversation_missing()}
    </p>
  {:else if failure !== null}
    <ViewerError line={m.connect_viewer_conversation_load_failed()} {onRetry} />
  {:else}
    <ViewerConversationSkeleton />
  {/if}
</article>
