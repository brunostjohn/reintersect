<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import { Avatar, Button, cn, Dialog, Dropdown, mergeProps, Tooltip } from "@reintersect/ui";
  import momentInstance from "moment";
  import { Delete, Ellipsis, LoaderCircle, Pencil, Send, Trash } from "@reintersect/ui/icons";
  import { useIntersectionObserver } from "runed";
  import { untrack } from "svelte";
  import { createDeletePostMutation } from "./messageBoardPostActions";
  import { reactiveQueryArgs, useSession } from "$lib/hooks";
  import { Tiptap } from "../ui";
  import { eden, type InferOutput } from "$lib/backendClient";
  import { createCommentMutation } from "./commentMutation";
  import MessageBoardPostComment from "./MessageBoardPostComment.svelte";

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

  const getTimeDisplay = (date: string | Date) => {
    const now = momentInstance();
    const postDate = momentInstance(date);
    const diffInDays = now.diff(postDate, "days");

    return diffInDays >= 2 ? postDate.format("MMM D, YYYY") : postDate.fromNow();
  };

  let moment = $state(getTimeDisplay(post.createdAt));
  let containerDiv = $state<HTMLDivElement | null>(null);
  let isVisible = $state(false);

  $effect(() => {
    untrack(() =>
      useIntersectionObserver(
        () => containerDiv,
        (entries) => {
          const entry = entries[0];
          if (!entry) return;
          isVisible = entry.isIntersecting;

          // Handle infinite loading if this is the last post
          if (isLastPost && entry.isIntersecting) {
            fetchNextPage();
          }
        }
      )
    );
  });

  $effect(() => {
    const now = momentInstance();
    const postDate = momentInstance(post.createdAt);
    const diffInDays = now.diff(postDate, "days");

    // Only set up interval for relative times (less than 2 days old) and when visible
    if (diffInDays < 2 && isVisible) {
      const interval = setInterval(() => {
        moment = getTimeDisplay(post.createdAt);
      }, 1000);
      return () => clearInterval(interval);
    }
  });

  let dialogOpen = $state(false);

  const utils = eden.getUtils();
  const deletePostMutation = createDeletePostMutation(
    utils,
    () => ({
      teamSlug,
      postId: post.id,
    }),
    () => (dialogOpen = false)
  );

  let commentContent = $state<JSONContent | null>(null);
  const commentMutation = createCommentMutation(
    utils,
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

  const commentsQuery = eden
    .team(reactiveQueryArgs(() => ({ slug: teamSlug })))
    .messageBoardPost(reactiveQueryArgs(() => ({ postId: post.id })))
    .infiniteComments.get.createInfiniteQuery(
      reactiveQueryArgs(() => ({ limit: expandComments ? 4 : 1 })),
      { getNextPageParam: (lastPage) => lastPage?.nextCursor }
    );

  let lastViewingComment = $state<HTMLElement>();
  let observer = $state<IntersectionObserver | null>(null);

  $effect(() => {
    if (!lastViewingComment) return;

    try {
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
    } catch (error) {
      // i could add some error handling here
      console.error(error);
    }
  });
</script>

<div
  class={cn(
    "overflow-hidden rounded-xl bg-muted",
    post.pending && "pointer-events-none animate-pulse"
  )}
  bind:this={containerDiv}
>
  <div class="mb-4 flex items-center gap-2 p-4 pb-0">
    <Avatar.Root class="h-8 w-8">
      <Avatar.Image src={authorImage} />
      <Avatar.Fallback class="bg-muted-foreground/20 text-sm">{initials}</Avatar.Fallback>
    </Avatar.Root>
    <div class="flex flex-col gap-1">
      <p class="tracking-tigher leading-none">{authorName} posted...</p>
      <p class="text-xs leading-none tracking-tighter text-muted-foreground">
        {post.author?.subtitle}
      </p>
    </div>
    <div class="ml-auto flex items-center gap-2">
      {#if !post.pending}
        <p class="text-sm text-muted-foreground">{moment}</p>
      {/if}
      {#if post.author?.user.id === sessionStore?.user?.id}
        <Dialog.Root bind:open={dialogOpen}>
          <Dialog.Trigger>
            {#snippet child({ props: dialogTriggerProps })}
              <Dropdown.Root>
                <Dropdown.Trigger>
                  {#snippet child({ props: dropdownProps })}
                    <Tooltip.Root delayDuration={500}>
                      <Tooltip.Trigger>
                        {#snippet child({ props: tooltipProps })}
                          <Button
                            {...mergeProps(tooltipProps, dropdownProps)}
                            variant="ghost"
                            class="group h-fit w-fit p-0"
                          >
                            <Ellipsis
                              class="h-6 w-6 text-muted-foreground transition-all group-hover:text-foreground"
                            />
                          </Button>
                        {/snippet}
                      </Tooltip.Trigger>
                      <Tooltip.Content>More options</Tooltip.Content>
                    </Tooltip.Root>
                  {/snippet}
                </Dropdown.Trigger>
                <Dropdown.Content>
                  <Dropdown.Item {...dialogTriggerProps}>
                    <Trash class="mr-2 size-4" />
                    <span>Delete</span>
                  </Dropdown.Item>
                  <!-- <Dropdown.Item>
                    <Pencil class="mr-2 size-4" />
                    <span>Edit</span>
                  </Dropdown.Item> -->
                </Dropdown.Content>
              </Dropdown.Root>
            {/snippet}
          </Dialog.Trigger>
          <Dialog.Content
            escapeKeydownBehavior={$deletePostMutation.isPending ? "ignore" : "close"}
            interactOutsideBehavior={$deletePostMutation.isPending ? "ignore" : "close"}
          >
            <Dialog.Title>Are you sure you want to delete this post?</Dialog.Title>
            <Dialog.Description>
              This action cannot be undone. You will not be able to recover this post.
            </Dialog.Description>
            <Dialog.Footer class="mt-4 flex flex-col gap-2 md:flex-row">
              {#if !$deletePostMutation.isPending}
                <Button
                  variant="outline"
                  onclick={() => (dialogOpen = false)}
                  disabled={$deletePostMutation.isPending}
                  class="">Cancel</Button
                >
              {/if}
              <Button
                variant="destructive"
                onclick={() => $deletePostMutation.mutate()}
                disabled={$deletePostMutation.isPending}
              >
                {#if $deletePostMutation.isPending}
                  <LoaderCircle class="size-4 animate-spin" /> Please wait...
                {:else}
                  Delete
                {/if}
              </Button>
            </Dialog.Footer>
          </Dialog.Content>
        </Dialog.Root>
      {/if}
    </div>
  </div>

  <p class="mb-2 px-4 text-3xl font-semibold">{post.title}</p>
  <Tiptap json={post.content as JSONContent} editable={false} autofocus={false} class="mb-4 px-2" />

  <div class="mt-4 flex items-center gap-2 bg-muted-foreground/20 p-4">
    <Avatar.Root class="h-8 w-8">
      <Avatar.Image src={sessionStore?.user?.image} />
      <Avatar.Fallback class="bg-muted-foreground/20 text-sm">
        {sessionStore?.user?.firstName?.[0]}{sessionStore?.user?.lastName?.[0]}
      </Avatar.Fallback>
    </Avatar.Root>
    <Tiptap bind:json={commentContent} placeholder="Add a comment..." disableDragHandle />
    <Tooltip.Root delayDuration={1000}>
      <Tooltip.Trigger>
        {#snippet child({ props })}
          <Button
            {...props}
            class="align-center flex aspect-square h-fit items-center justify-center rounded-full bg-violet-500/50 !p-2 leading-none tracking-tighter transition-all hover:bg-violet-500"
            variant="secondary"
            disabled={!isSubmittable || $commentMutation.isPending}
            onclick={handleSubmit}
          >
            {#if $commentMutation.isPending}
              <LoaderCircle class="size-4 animate-spin" />
            {:else}
              <Send class="size-4" />
            {/if}
          </Button>
        {/snippet}
      </Tooltip.Trigger>
      <Tooltip.Content>Post</Tooltip.Content>
    </Tooltip.Root>
  </div>
  {#if $commentsQuery.data}
    {#each $commentsQuery.data.pages as page}
      {#each page.comments as comment, i}
        <MessageBoardPostComment {comment} />
        {#if expandComments && i === page.comments.length - 1 && $commentsQuery.hasNextPage}
          <div bind:this={lastViewingComment}></div>
        {/if}
      {/each}
    {/each}
    {#if !expandComments && $commentsQuery.hasNextPage}
      <Button
        variant="ghost"
        href={`/teams/${teamSlug}/messageBoard/${post.id}`}
        class="mx-2 mb-2 h-fit p-2 py-1 hover:bg-muted-foreground/20"
      >
        Show more
      </Button>
    {/if}
  {/if}
</div>
