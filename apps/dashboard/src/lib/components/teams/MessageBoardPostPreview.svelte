<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import { Avatar, cn } from "@reintersect/ui";
  import { useTimestamp, type useSession } from "$lib/hooks";
  import { Tiptap } from "@reintersect/ui/tiptap";
  import { type InferOutput } from "$lib/backendClient";
  import HighCommenters from "./HighCommenters.svelte";
  import PostActionsDropdown from "./PostActionsDropdown.svelte";
  import MessageBoardPostActions from "./MessageBoardPostActions.svelte";
  import MessageBoardPostReactionList from "./MessageBoardPostReactionList.svelte";
  import { useQueryClient } from "@tanstack/svelte-query";
  import { edenRaw, queries } from "$lib/backendClient";

  interface Props {
    post: InferOutput["team"][":slug"]["infiniteMessageBoardPost"]["get"]["posts"][number] & {
      pending?: true;
    };
    teamSlug: string;
    isLastPost?: boolean;
    fetchNextPage?: () => void;
    expandComments?: boolean;
    sessionStore: ReturnType<typeof useSession>;
  }

  const {
    post,
    teamSlug,
    isLastPost = false,
    fetchNextPage = () => {},
    expandComments = false,
    sessionStore,
  }: Props = $props();

  const authorImage = $derived(
    post.pending ? sessionStore?.user?.image : post.author?.user?.imageUrl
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

  const timestamp = useTimestamp(
    () => ({
      time: post.createdAt,
    }),
    () => {
      if (isLastPost) {
        fetchNextPage();
      }
    }
  );

  const queryClient = useQueryClient();
  const ONE_MINUTE = 5 * 60 * 1000;
  let lastPrefetch = null as Date | null;
  let isPrefetching = false;
  const hoverPrefetch = async () => {
    if (
      isPrefetching ||
      (lastPrefetch instanceof Date && lastPrefetch.getTime() + ONE_MINUTE > Date.now())
    )
      return;

    isPrefetching = true;

    const postOptions = queries
      .team({ slug: teamSlug })
      .messageBoardPost({ postId: post.id })
      .get.queryOptions();

    const commentOptions = queries
      .team({ slug: teamSlug })
      .messageBoardPost({ postId: post.id })
      .infiniteComments.get.infiniteQueryOptions({ query: { limit: 50 } });

    await Promise.all([
      queryClient.prefetchQuery(postOptions),
      queryClient.prefetchInfiniteQuery({
        ...commentOptions,
        initialPageParam: undefined,
        getNextPageParam: (lastPage) => lastPage?.nextCursor,
      }),
    ]);

    lastPrefetch = new Date();
    isPrefetching = false;
  };
</script>

<a href={`/circles/${teamSlug}/conversation/${post.id}`} class="contents">
  <div
    class="border-muted-foreground overflow-hidden rounded-xl border border-opacity-[20%] transition-all hover:border-opacity-30"
    class:pointer-events-none={post.pending}
    class:animate-pulse={post.pending}
    class:border-muted-foreground={!post.pending && !expandComments}
    class:border-opacity-30={!post.pending && !expandComments}
    class:hover:border-muted-foreground={!post.pending && !expandComments}
    bind:this={timestamp.element}
  >
    <div class="mb-4 flex items-center gap-2 p-6 pb-0">
      <Avatar.Root class="size-10">
        <Avatar.Image src={authorImage} />
        <Avatar.Fallback class="bg-muted-foreground/20 text-sm">{initials}</Avatar.Fallback>
      </Avatar.Root>
      <div class="flex flex-col gap-1">
        {#if post.pending}
          <p class="text-muted-foreground text-sm">Posting...</p>
        {:else}
          <p class="tracking-tigher leading-none">{authorName} posted...</p>
          {#if post.author?.subtitle}
            <p class="text-muted-foreground text-xs leading-none tracking-tighter">
              {post.author?.subtitle}
            </p>
          {/if}
        {/if}
      </div>
      <div class="ml-auto flex items-center gap-2">
        {#if !post.pending}
          <p class="text-muted-foreground text-sm">{timestamp.time}</p>
        {/if}
        {#if post.author?.user.id === sessionStore?.user?.id}
          <PostActionsDropdown postId={post.id} {teamSlug} />
        {/if}
      </div>
    </div>

    <Tiptap
      class="mb-2 px-6 text-3xl font-semibold"
      json={post.title as JSONContent}
      type="title"
      editable={false}
      autofocus={false}
      disableDefaultExtensions
    />
    <Tiptap
      json={post.content as JSONContent}
      editable={false}
      autofocus={false}
      class="mb-6 px-6"
      type="posts"
    />

    <div class="flex flex-wrap items-center gap-2 px-6" class:mb-6={!expandComments}>
      <MessageBoardPostActions {post} {teamSlug} viewingInfinite={true} />
      {#if post?.highCommenters?.length > 0}
        <HighCommenters {post} />
      {/if}
      {#if post?.reactions?.length > 0}
        <MessageBoardPostReactionList {post} {teamSlug} viewingInfinite={true} />
      {/if}
    </div>
  </div>
</a>
