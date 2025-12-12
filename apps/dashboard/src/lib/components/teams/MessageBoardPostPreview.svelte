<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import { Avatar, cn } from "@reintersect/ui";
  import { useHoverPrefetch, useTimestamp } from "$lib/hooks";
  import { Tiptap } from "@reintersect/ui/tiptap";
  import HighCommenters from "./HighCommenters.svelte";
  import PostActionsDropdown from "./PostActionsDropdown.svelte";
  import MessageBoardPostActions from "./MessageBoardPostActions.svelte";
  import MessageBoardPostReactionList from "./MessageBoardPostReactionList.svelte";
  import { thisPost } from "@reintersect/backend/zeroSchema";
  import type { PostsInCircleResult } from "@reintersect/backend/zeroSchema";
  import { wrapApollo } from "$lib/utils";
  import { useAuthContext } from "$lib/components/AuthGuard.svelte";
  import { resolve } from "$app/paths";
  import { useResizeObserver } from "runed";

  interface Props {
    post: PostsInCircleResult[number];
    teamSlug: string;
    isLastPost?: boolean;
    fetchNextPage?: () => void;
    expandComments?: boolean;
  }

  const {
    post,
    teamSlug,
    isLastPost = false,
    fetchNextPage = () => {},
    expandComments = false,
  }: Props = $props();

  const timestamp = useTimestamp(
    () => ({
      time: new Date(post.createdAt),
    }),
    () => {
      if (isLastPost) {
        fetchNextPage();
      }
    }
  );

  const auth = useAuthContext();

  const hoverPrefetch = useHoverPrefetch((auth) => ({
    queries: [thisPost(auth, { memberId: auth.memberId, postId: post.id })],
  }));

  let contentContainer = $state<HTMLDivElement | null>(null);
  let tiptapOverflowing = $state(false);

  useResizeObserver(
    () => contentContainer,
    ([entry]) => {
      if (!entry) return;

      const tiptapElement = contentContainer?.children[0] as HTMLDivElement | null;
      if (!tiptapElement) return;

      if (tiptapElement.scrollHeight > entry.contentRect.height) {
        tiptapOverflowing = true;
      } else {
        tiptapOverflowing = false;
      }
    }
  );
</script>

<a
  href={resolve(`/circles/${teamSlug}/conversation/${post.id}`)}
  class="contents"
  {@attach hoverPrefetch.attachment}
>
  <div
    class="border-muted-foreground my-2 overflow-hidden rounded-xl border border-opacity-[20%] transition-all hover:border-opacity-30"
    class:mb-0={isLastPost}
    class:pointer-events-none={false}
    class:animate-pulse={false}
    class:border-muted-foreground={!false && !expandComments}
    class:border-opacity-30={!false && !expandComments}
    class:hover:border-muted-foreground={!false && !expandComments}
    bind:this={timestamp.element}
  >
    <div class="mb-4 flex items-center gap-2 p-6 pb-0">
      <Avatar.Root class="size-10">
        <Avatar.Image src={wrapApollo(post.author?.user?.image)} />
        <Avatar.Fallback class="bg-muted-foreground/20 text-sm"
          >{post.author?.user?.firstName?.[0]}{post.author?.user?.lastName?.[0]}</Avatar.Fallback
        >
      </Avatar.Root>
      <div class="flex flex-col gap-1">
        {#if false}
          <p class="text-muted-foreground text-sm">Posting...</p>
        {:else}
          <p class="tracking-tigher leading-none">
            {post.author?.user?.firstName}
            {post.author?.user?.lastName} posted...
          </p>
          {#if post.author?.subtitle}
            <p class="text-muted-foreground text-xs leading-none tracking-tighter">
              {post.author?.subtitle}
            </p>
          {/if}
        {/if}
      </div>
      <div class="ml-auto flex items-center gap-2">
        {#if !false}
          <p class="text-muted-foreground text-sm">{timestamp.time}</p>
        {/if}
        {#if post.author?.user?.id === auth.userId}
          <PostActionsDropdown postId={post.id} {teamSlug} />
        {/if}
      </div>
    </div>

    <Tiptap
      class="mb-2 px-6 text-3xl font-semibold"
      json={post.title as unknown as JSONContent}
      type="title"
      editable={false}
      autofocus={false}
      disableDefaultExtensions
    />
    <div
      class="max-h-[150px] overflow-hidden"
      class:-mb-10={tiptapOverflowing}
      bind:this={contentContainer}
    >
      <Tiptap
        json={post.content as unknown as JSONContent}
        editable={false}
        autofocus={false}
        class={cn("pointer-events-none relative mb-6 overflow-hidden px-6", {
          "after:to-card after:absolute after:inset-0 after:h-full after:w-full after:bg-gradient-to-b after:from-transparent after:from-[0px] after:to-[100px] after:content-['']":
            tiptapOverflowing,
        })}
        type="posts"
      />
    </div>

    <div class="relative flex flex-wrap items-center gap-2 px-6" class:mb-6={!expandComments}>
      <MessageBoardPostActions {post} {teamSlug} viewingInfinite={true} />
      {#if post?.comments?.length > 0}
        <HighCommenters {post} />
      {/if}
      {#if post?.reactions?.length > 0}
        <MessageBoardPostReactionList {post} {teamSlug} viewingInfinite={true} />
      {/if}
    </div>
  </div>
</a>
