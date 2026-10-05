<script lang="ts">
  import type { connectIdentity } from "@reintersect/connect-svelte/connectIdentity";
  import type { JSONContent } from "@tiptap/core";
  import type { floatingReplyPane } from "./floatingReplyPane.svelte";
  import type { ConversationListController, DecisionPost } from "./types";
  import { queries } from "@reintersect/zero";
  import { analytics } from "$lib/analytics";
  import ConnectedReadOnlyBanner from "$lib/components/connect/ConnectedReadOnlyBanner.svelte";
  import { useCircleWritable } from "$lib/components/connect/circleWritable.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { commentEditKey, editDrafts } from "$lib/stores/editDrafts.svelte";
  import CreateNewPostReply from "./CreateNewPostReply.svelte";
  import { usePostUnread } from "./postUnread.svelte";
  import { useThreadComposerState } from "./threadComposerState.svelte";
  import { threadFollow } from "./threadFollow.svelte";
  import UnreadReplies from "./UnreadReplies.svelte";

  interface Props {
    post: DecisionPost;
    pane: ReturnType<typeof floatingReplyPane>;
    controller: ConversationListController | undefined;
    connection: ReturnType<typeof connectIdentity> | undefined;
    viewportInsetHeight?: number;
  }

  let { post, pane, controller, connection, viewportInsetHeight = $bindable(0) }: Props = $props();

  const circleWritable = useCircleWritable();
  const threadComposer = useThreadComposerState();
  const unread = usePostUnread();
  const follow = threadFollow(() => ({
    postId: post.id,
    teamId: post.teamId,
    composer: threadComposer,
    controller,
  }));

  const latestOwnReply = useZeroQuery(() =>
    queries.replies.latestOwnInPost({ postId: post.id, teamId: post.teamId }),
  );

  let composerHeight = $state(0);
  let composerRef = $state<HTMLDivElement>();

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
</script>

{#if connection?.readOnly}
  {#if connection.counterpart}
    <div
      class="sticky bottom-0 z-10 mx-auto max-w-screen-xl bg-background px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-2 sm:px-6 lg:px-8"
    >
      <ConnectedReadOnlyBanner
        workspace={connection.counterpart.displayName}
        since={connection.readOnlySince}
        ownPeerId={connection.ownPeerId}
        peers={connection.peers}
      />
    </div>
  {/if}
{:else if circleWritable.current}
  <CreateNewPostReply
    loadedTarget={controller?.loadedRows.find((row) => row.replyId === threadComposer.floatingTargetId)}
    {post}
    {pane}
    bind:ref={composerRef}
    bind:height={composerHeight}
    bind:viewportInsetHeight
    onCreated={(id, targetId) => {
      composerHeight = composerRef?.offsetHeight ?? composerHeight;
      follow.created(id, targetId);
    }}
    onNavigateTarget={follow.resume}
    onEditLastReply={editLastOwnReply}
  >
    {#snippet navigation()}
      <UnreadReplies
        {unread}
        postId={post.id}
        teamId={post.teamId}
        {controller}
        onViewSentReply={follow.sentReplyId ? follow.viewSentReply : undefined}
      />
    {/snippet}
  </CreateNewPostReply>
  <div aria-hidden="true" style:height="{composerHeight}px"></div>
{/if}
