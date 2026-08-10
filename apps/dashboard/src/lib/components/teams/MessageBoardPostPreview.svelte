<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { CirclePost } from "$lib/components/teams/types";
  import { MaybeStaticContent } from "@reintersect/tiptap/svelte";
  import { cn, DropdownContextMenu, Separator, Timestamp } from "@reintersect/ui";
  import { getInitialConversationEventPageQuery, queries } from "@reintersect/zero";
  import { usePrefetch } from "@reintersect/zero-svelte";
  import { useResizeObserver } from "runed";
  import { resolve } from "$app/paths";
  import PostReactionList from "$lib/components/reactions/PostReactionList.svelte";
  import { HereIndicator } from "$lib/components/teams";
  import HighCommenters from "$lib/components/teams/HighCommenters.svelte";
  import MessageBoardPostActions from "$lib/components/teams/MessageBoardPostActions.svelte";
  import PostActionsDropdown from "$lib/components/teams/PostActionsDropdown.svelte";
  import PostPreviewDropdownActions from "$lib/components/teams/PostPreviewDropdownActions.svelte";
  import PostPreviewSubscriptionIndicator from "$lib/components/teams/PostPreviewSubscriptionIndicator.svelte";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";
  import { usePostPresence } from "$lib/hooks";
  import { shouldOpenRichContentContextMenu } from "$lib/richContentContextMenu";

  interface Props {
    post: CirclePost;
    teamSlug: string;
    fetchNextPage?: () => void;
    expandComments?: boolean;
  }

  const { post, teamSlug, fetchNextPage = () => {}, expandComments = false }: Props = $props();

  const presence = usePostPresence(() => post.id);

  let prefetchIntent = $state(false);
  const latchPrefetch = () => {
    prefetchIntent = true;
  };

  const _postPrefetch = usePrefetch(() => ({
    queries: prefetchIntent ? queries.posts.thisPost({ postId: post.id }) : undefined,
  }));

  const _commentsPrefetch = usePrefetch(() => ({
    queries: prefetchIntent ? getInitialConversationEventPageQuery(post.id) : undefined,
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
        return;
      }

      tiptapOverflowing = false;
    },
  );
</script>

<a
  href={resolve(`/circles/${teamSlug}/conversation/${post.id}`)}
  class="contents"
  onpointerenter={latchPrefetch}
  onfocusin={latchPrefetch}
>
  <DropdownContextMenu.Root exclusive>
    <DropdownContextMenu.Area shouldOpen={shouldOpenRichContentContextMenu}>
      <div
        class="my-4 overflow-hidden rounded-xl border border-muted-foreground border-opacity-[20%] transition-all hover:border-opacity-30"
        class:border-muted-foreground={!expandComments}
        class:border-opacity-30={!expandComments}
        class:hover:border-muted-foreground={!expandComments}
      >
        <div class="mb-4 flex items-center gap-2 p-4 pb-0 sm:p-6 sm:pb-0">
          <AvatarWrapper
            memberId={post.authorId}
            user={post.author?.user ?? null}
            class="size-9 sm:size-10"
          />
          <div class="flex min-w-0 flex-col gap-1">
            <p class="tracking-tigher truncate text-sm leading-none sm:text-base">
              {post.author?.user?.firstName}
              {post.author?.user?.lastName}
              posted...
            </p>
            {#if post.author?.subtitle}
              <p class="text-xs leading-none tracking-tighter text-muted-foreground">
                {post.author?.subtitle}
              </p>
            {/if}
          </div>
          <div class="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
            <Timestamp time={post.createdAt} class="hidden sm:inline-flex" />
            <PostPreviewSubscriptionIndicator postId={post.id} />
            <PostActionsDropdown postId={post.id} {teamSlug} />
          </div>
        </div>

        <MaybeStaticContent
          content={post.title as unknown as JSONContent}
          type="title"
          config={{
            autofocus: false,
            disableDefaultExtensions: true,
          }}
          class="mb-2 px-4 text-xl font-semibold tracking-tight sm:px-6 sm:text-2xl"
        />
        <div
          class="max-h-[150px] overflow-hidden"
          class:-mb-10={tiptapOverflowing}
          bind:this={contentContainer}
        >
          <MaybeStaticContent
            content={post.content as unknown as JSONContent}
            type="posts"
            config={{
              autofocus: false,
            }}
            class={cn("pointer-events-none relative mb-6 overflow-hidden px-4 text-sm sm:px-6", {
              "after:absolute after:inset-0 after:h-full after:w-full after:bg-gradient-to-b after:from-transparent after:from-[0px] after:to-card after:to-[100px] after:content-['']":
                tiptapOverflowing,
            })}
          />
        </div>

        <div
          class="relative flex flex-wrap items-center gap-0 px-4 sm:px-6"
          class:mb-6={!expandComments}
        >
          <div class="flex items-center gap-2">
            {#if post.commentCount > 0}
              <HighCommenters {post} />
            {/if}
            {#if presence.viewerCount > 0}
              <HereIndicator count={presence.viewerCount} class="text-xs" />
            {/if}
          </div>
          {#if post.reactions.length > 0 && (post.commentCount > 0 || presence.viewerCount > 0)}
            <Separator orientation="vertical" class="mx-2 h-4" />
          {/if}

          {#if post.reactions.length > 0}
            <PostReactionList {post} />
          {/if}
          <MessageBoardPostActions {post} {teamSlug} hideReply />
        </div>
      </div>
    </DropdownContextMenu.Area>
    <PostPreviewDropdownActions {post} {teamSlug} />
  </DropdownContextMenu.Root>
</a>
