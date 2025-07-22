<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import { Avatar, Button, cn, Dialog, Dropdown, mergeProps, Tooltip } from "@reintersect/ui";
  import { Ellipsis, LoaderCircle, Send, Trash } from "@reintersect/ui/icons";
  import { useIntersectionObserver } from "runed";
  import { onMount, tick, untrack } from "svelte";
  import { createDeletePostMutation } from "./messageBoardPostActions";
  import { reactiveQueryArgs, useSession, useTimestamp } from "$lib/hooks";
  import { Tiptap } from "@reintersect/ui";
  import { eden, queries, type InferOutput } from "$lib/backendClient";
  import { createCommentMutation } from "./commentMutation";
  import MessageBoardPostComment from "./MessageBoardPostComment.svelte";
  import MessageBoardPostCommentFields from "./MessageBoardPostCommentFields.svelte";
  import MessageBoardPostComments from "./MessageBoardPostComments.svelte";
  import HighCommenters from "./HighCommenters.svelte";
  import PostActionsDropdown from "./PostActionsDropdown.svelte";
  import { createInfiniteQuery, useQueryClient } from "@tanstack/svelte-query";
  import { page } from "$app/state";
  import MessageBoardPostActions from "./MessageBoardPostActions.svelte";
  import MessageBoardPostReactionList from "./MessageBoardPostReactionList.svelte";

  interface Props {
    post: InferOutput["team"][":slug"]["infiniteMessageBoardPost"]["get"]["posts"][number] & {
      pending?: true;
    };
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
  const authorImage = $derived(
    post.pending ? sessionStore?.user?.image : post.author?.user.imageUrl
  );
  const author = $derived(post.pending ? sessionStore?.user : post.author?.user);
  const initials = $derived(
    author?.firstName && author?.lastName ? `${author.firstName[0]}${author.lastName[0]}` : ""
  );
  const authorName = $derived(
    post.author?.user.id === sessionStore?.user?.id || post.pending
      ? "You"
      : `${author?.firstName} ${author?.lastName}`
  );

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
    time: post.createdAt,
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
  <a href={`/circles/${teamSlug}/messageBoard/${post.id}`} class="contents">
    {@render postComponent()}
  </a>
{/if}

{#snippet postComponent()}
  <div
    class={cn(
      "overflow-hidden rounded-xl border transition-all",
      post.pending && "pointer-events-none animate-pulse",
      !expandComments && "hover:border-muted-foreground/30"
    )}
    bind:this={containerDiv}
  >
    <div class="mb-4 flex items-center gap-2 p-6 pb-0">
      <Avatar.Root class="size-10">
        <Avatar.Image src={authorImage} />
        <Avatar.Fallback class="bg-muted-foreground/20 text-sm">{initials}</Avatar.Fallback>
      </Avatar.Root>
      <div class="flex flex-col gap-1">
        {#if post.pending}
          <p class="text-sm text-muted-foreground">Posting...</p>
        {:else}
          <p class="tracking-tigher leading-none">{authorName} posted...</p>
          {#if post.author?.subtitle}
            <p class="text-xs leading-none tracking-tighter text-muted-foreground">
              {post.author?.subtitle}
            </p>
          {/if}
        {/if}
      </div>
      <div class="ml-auto flex items-center gap-2">
        {#if !post.pending}
          <p class="text-sm text-muted-foreground">{timestamp.time}</p>
        {/if}
        {#if post.author?.user.id === sessionStore?.user?.id}
          <PostActionsDropdown postId={post.id} {teamSlug} />
        {/if}
      </div>
    </div>

    <p class="mb-2 px-6 text-3xl font-semibold">{post.title}</p>
    <Tiptap
      json={post.content as JSONContent}
      editable={false}
      autofocus={false}
      bind:this={replyEditor}
      class="mb-6 px-6"
    />

    <div class="flex flex-wrap items-center gap-2 px-6" class:mb-6={!expandComments}>
      <MessageBoardPostActions {post} {teamSlug} viewingInfinite={false} />
      {#if post?.highCommenters?.length > 0}
        <HighCommenters {post} />
      {/if}
      {#if post?.reactions?.length > 0}
        <MessageBoardPostReactionList {post} {teamSlug} viewingInfinite={false} />
      {/if}
    </div>

    {#if expandComments}
      <MessageBoardPostCommentFields {teamSlug} postId={post.id} />
      <MessageBoardPostComments {teamSlug} postId={post.id} />
    {/if}
  </div>
{/snippet}
