<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import { Avatar, cn } from "@reintersect/ui";
  import { useIntersectionObserver } from "runed";
  import { onMount, tick, untrack } from "svelte";
  import { reactiveQueryArgs, useSession, useTimestamp } from "$lib/hooks";
  import { Tiptap } from "@reintersect/ui/tiptap";
  import { queries } from "$lib/backendClient";
  import { createCommentMutation } from "./commentMutation";
  import MessageBoardPostCommentFields from "./MessageBoardPostCommentFields.svelte";
  import MessageBoardPostComments from "./MessageBoardPostComments.svelte";
  import HighCommenters from "./HighCommenters.svelte";
  import PostActionsDropdown from "./PostActionsDropdown.svelte";
  import { createInfiniteQuery, useQueryClient } from "@tanstack/svelte-query";
  import { page } from "$app/state";
  import MessageBoardPostActions from "./MessageBoardPostActions.svelte";
  import MessageBoardPostReactionList from "./MessageBoardPostReactionList.svelte";
  import type { ThisPostResult } from "@reintersect/backend/zeroSchema";
  import { wrapApollo } from "$lib/utils";
  import { resolve } from "$app/paths";

  interface Props {
    post: ThisPostResult;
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

  const sessionStore = useSession();

  let containerDiv = $state<HTMLDivElement | null>(null);

  $effect(() => {
    untrack(() =>
      useIntersectionObserver(
        () => containerDiv,
        (entries) => {
          const entry = entries[0];
          if (!entry) return;

          // Handle infinite loading if this is the last post
          if (isLastPost && entry.isIntersecting) {
            fetchNextPage();
          }
        }
      )
    );
  });

  const timestamp = useTimestamp(() => ({
    time: new Date(post.createdAt),
    element: containerDiv!,
  }));

  const queryClient = useQueryClient();

  let commentContent = $state<JSONContent | null>(null);
  const commentMutation = createCommentMutation(
    queryClient,
    () => ({
      postId: post.id,
      teamSlug,
    }),
    () => {
      commentContent = null;
    }
  );

  const isSubmittable = $derived(
    commentContent !== null && "content" in (commentContent?.content?.[0] ?? {})
  );
  const handleSubmit = () => {
    if (!isSubmittable) return;
    $commentMutation.mutate({ content: commentContent });
  };

  const commentsOptions = $derived(
    queries
      .team({ slug: teamSlug })
      .messageBoardPost({ postId: post.id })
      .infiniteComments.get.infiniteQueryOptions({ query: { limit: expandComments ? 4 : 1 } })
  );
  const commentsQuery = createInfiniteQuery(
    reactiveQueryArgs(() => ({
      ...commentsOptions,
      getNextPageParam: (lastPage) => lastPage?.nextCursor,
    }))
  );

  let lastViewingComment = $state<HTMLElement>();
  let observer = $state<IntersectionObserver | null>(null);

  $effect(() => {
    if (!lastViewingComment) return;

    // disconnect existing observer
    if (observer) {
      observer.disconnect();
    }

    // set an observer on the last viewing comment then if entry is intersecting and there is a next page, fetch the next page
    observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && $commentsQuery.hasNextPage) {
        $commentsQuery.fetchNextPage();
      }
    });

    // observe the last viewing comment
    if (lastViewingComment) {
      observer.observe(lastViewingComment);
    }

    // cleanup when done
    return () => {
      observer?.disconnect();
    };
  });

  let replyEditor = $state<Tiptap | null>(null);

  onMount(async () => {
    await tick();
    if (page.state.focusReply) {
      replyEditor?.scollIntoView();
      await tick();
      replyEditor?.focusEditor();
      page.state.focusReply = false;
    }
  });
</script>

{#if expandComments}
  {@render postComponent()}
{:else}
  <a
    href={resolve("/circles/[slug]/conversation/[id]", {
      slug: teamSlug,
      id: post.id,
    })}
    class="contents"
  >
    {@render postComponent()}
  </a>
{/if}

{#snippet postComponent()}
  <div
    class={cn(
      "overflow-hidden rounded-xl border transition-all",
      !expandComments && "hover:border-muted-foreground/30"
    )}
    bind:this={containerDiv}
  >
    <div class="mb-4 flex items-center gap-2 p-6 pb-0">
      <Avatar.Root class="size-10">
        <Avatar.Image src={wrapApollo(post.author?.user?.image)} />
        <Avatar.Fallback class="bg-muted-foreground/20 text-sm"
          >{post.author?.user?.firstName?.[0]}{post.author?.user?.lastName?.[0]}</Avatar.Fallback
        >
      </Avatar.Root>
      <div class="flex flex-col gap-1">
        <p class="tracking-tigher leading-none">
          {post.author?.user?.firstName}
          {post.author?.user?.lastName} posted...
        </p>
        {#if post.author?.subtitle}
          <p class="text-muted-foreground text-xs leading-none tracking-tighter">
            {post.author?.subtitle}
          </p>
        {/if}
      </div>
      <div class="ml-auto flex items-center gap-2">
        <p class="text-muted-foreground text-sm">{timestamp.time}</p>
        {#if post?.author?.user?.id === sessionStore?.user?.id}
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
    <Tiptap
      json={post.content as JSONContent}
      editable={false}
      autofocus={false}
      bind:this={replyEditor}
      class="mb-6 px-6"
      type="posts"
    />

    <div class="flex flex-wrap items-center gap-2 px-6" class:mb-6={!expandComments}>
      <MessageBoardPostActions {post} {teamSlug} viewingInfinite={false} />
      {#if post?.comments?.length > 0}
        <HighCommenters {post} />
      {/if}
      {#if post?.TeamMessageBoardPostReaction?.length > 0}
        <MessageBoardPostReactionList {post} {teamSlug} viewingInfinite={false} />
      {/if}
    </div>

    {#if expandComments}
      <MessageBoardPostCommentFields {teamSlug} postId={post.id} />
      <MessageBoardPostComments {teamSlug} postId={post.id} {post} />
    {/if}
  </div>
{/snippet}
