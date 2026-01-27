<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import { Avatar, cn, Timestamp, DropdownContextMenu } from "@reintersect/ui";
  import { useIntersectionObserver } from "runed";
  import { onMount, tick, untrack } from "svelte";
  import { Tiptap } from "@reintersect/ui/tiptap";
  import MessageBoardPostCommentFields from "./MessageBoardPostCommentFields.svelte";
  import MessageBoardPostComments from "./MessageBoardPostComments.svelte";
  import HighCommenters from "./HighCommenters.svelte";
  import PostActionsDropdown from "./PostActionsDropdown.svelte";
  import { page } from "$app/state";
  import MessageBoardPostActions from "./MessageBoardPostActions.svelte";
  import MessageBoardPostReactionList from "./MessageBoardPostReactionList.svelte";
  import type { ThisPostResult } from "@reintersect/backend/zeroSchema";
  import { wrapApollo } from "$lib/utils";
  import { resolve } from "$app/paths";
  import { useAuthContext } from "$lib/components/AuthGuard.svelte";
  import PostPreviewDropdownActions from "./PostPreviewDropdownActions.svelte";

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

  const auth = useAuthContext();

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
  <a href={resolve(`/circles/${teamSlug}/conversation/${post.id}`)} class="contents">
    {@render postComponent()}
  </a>
{/if}

{#snippet postComponent()}
  <DropdownContextMenu.Root exclusive>
    <DropdownContextMenu.Area>
      <div
        class={cn(
          "overflow-hidden rounded-xl border transition-all",
          !expandComments && "hover:border-muted-foreground/30"
        )}
        bind:this={containerDiv}
      >
        <div class="mb-4 flex items-center gap-2 p-6 pb-0">
          <Avatar.Root class="size-10">
            <Avatar.Image src={wrapApollo(post.author?.user?.image)} loading="lazy" />
            <Avatar.Fallback class="bg-muted-foreground/20 text-sm"
              >{post.author?.user?.firstName?.[0]}{post.author?.user
                ?.lastName?.[0]}</Avatar.Fallback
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
            <Timestamp time={post.createdAt} />
            <PostActionsDropdown postId={post.id} {teamSlug} />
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
          {#if post?.reactions?.length > 0}
            <MessageBoardPostReactionList {post} />
          {/if}
        </div>

        {#if expandComments}
          <MessageBoardPostCommentFields postId={post.id} />
          <MessageBoardPostComments {post} />
        {/if}
      </div>
    </DropdownContextMenu.Area>
    <PostPreviewDropdownActions {post} {teamSlug} />
  </DropdownContextMenu.Root>
{/snippet}
