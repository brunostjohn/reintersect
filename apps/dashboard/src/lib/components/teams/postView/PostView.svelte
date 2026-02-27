<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import { queries } from "@reintersect/backend/zero";
  import { Button, Separator, Timestamp } from "@reintersect/ui";
  import type { JSONContent } from "@tiptap/core";
  import ReactionList from "./ReactionList.svelte";
  import Actions from "./Actions.svelte";
  import Header from "./Header.svelte";
  import Author from "./Author.svelte";
  import CreateNewPostReply from "./CreateNewPostReply.svelte";
  import PostActionsDropdown from "../PostActionsDropdown.svelte";
  import { testIdProps } from "$lib/utils";
  import { DropdownContextMenu } from "@reintersect/ui";
  import PostPreviewDropdownActions from "../PostPreviewDropdownActions.svelte";
  import { MaybeStaticContent } from "@reintersect/ui/tiptap";
  import { Virtualizer, type VirtualizerHandle } from "virtua/svelte";
  import Reply from "./Reply.svelte";
  import { useResizeObserver } from "runed";
  import ReplyCounter from "./ReplyCounter.svelte";
  import { useAuthContext } from "$lib/components/AuthGuard.svelte";
  import { useZero } from "$lib/components/zero";
  import { mutators } from "@reintersect/backend/zero";
  import { createId } from "@paralleldrive/cuid2";

  interface Props {
    post: NonNullable<QueryResultType<typeof queries.posts.thisPost>>;
    teamSlug: string;
  }

  const { post, teamSlug }: Props = $props();

  let postViewRef = $state<HTMLElement | undefined>(undefined);
  let headerRef = $state<HTMLDivElement | undefined>(undefined);
  let list = $state<VirtualizerHandle | null>(null);

  let postViewHeight = $state(postViewRef?.clientHeight ?? 0);

  const marginHeight = $derived(Math.max(0, (postViewHeight ?? 0) - (list?.getScrollSize() ?? 0)));

  useResizeObserver(
    () => postViewRef,
    ([entry]) => {
      postViewHeight = entry.target.clientHeight ?? 0;
    }
  );

  const auth = useAuthContext();
  const isSubscribed = $derived(
    post.subscribers?.teamMember?.memberId === auth.memberId &&
      post.subscribers?.receiveNotifications
  );

  const z = useZero();

  const handleSubscribe = async () => {
    z.mutate(
      mutators.post.subscribeComments({
        postId: post.id,
        id: createId(),
        receiveNotifications: true,
      })
    );
  };
  const handleUnsubscribe = async () => {
    z.mutate(
      mutators.post.subscribeComments({
        postId: post.id,
        id: createId(),
        receiveNotifications: false,
      })
    );
  };
</script>

<Header {post} {teamSlug} bind:ref={headerRef} />

<div class="mx-auto flex max-w-screen-xl flex-col gap-6 p-8 pb-3 pt-4" bind:this={postViewRef}>
  <div class="flex items-center justify-between">
    <Author {post} />
    <div class="ml-auto flex items-center gap-2">
      <Timestamp time={post.createdAt} />
      <DropdownContextMenu.Root exclusive>
        <DropdownContextMenu.Area>
          <PostActionsDropdown {...testIdProps("postActions")} postId={post.id} {teamSlug} />
        </DropdownContextMenu.Area>
        <PostPreviewDropdownActions {post} {teamSlug} />
      </DropdownContextMenu.Root>
    </div>
  </div>

  <MaybeStaticContent
    {...testIdProps("postTitle")}
    content={post.title as unknown as JSONContent}
    type="title"
    editable={false}
    config={{
      autofocus: false,
      disableDefaultExtensions: true,
    }}
    class="text-3xl font-semibold"
  />

  <MaybeStaticContent
    {...testIdProps("postContent")}
    content={post.content as JSONContent}
    editable={false}
    config={{
      autofocus: false,
    }}
    type="posts"
  />

  <div class="flex flex-wrap items-center gap-2">
    <ReactionList {post} />
    <Actions {post} {teamSlug} />
  </div>

  <Separator />

  <div class="-mb-4 flex items-center gap-3">
    <p class="text-lg font-semibold">Activity</p>

    <ReplyCounter {post} />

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

  <Virtualizer
    data={post.comments?.filter((comment) => !comment.repliesToId)}
    getKey={(reply) => reply.id}
    overscan={3}
    scrollRef={document.getElementById("main-content") as HTMLElement}
    startMargin={marginHeight}
    bind:this={list}
  >
    {#snippet children(reply)}
      <Reply {reply} {teamSlug} />
    {/snippet}
  </Virtualizer>

  <CreateNewPostReply {post} />
</div>
