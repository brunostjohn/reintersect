<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { JSONContent } from "@tiptap/core";
  import { queries } from "@reintersect/backend/zero";
  import { Avatar, cn, DropdownContextMenu, Timestamp } from "@reintersect/ui";
  import { MaybeStaticContent } from "@reintersect/ui/tiptap";
  import { useResizeObserver } from "runed";
  import { resolve } from "$app/paths";
  import { useAuthContext } from "$lib/components/AuthGuard.svelte";
  import HighCommenters from "$lib/components/teams/HighCommenters.svelte";
  import MessageBoardPostActions from "$lib/components/teams/MessageBoardPostActions.svelte";
  import MessageBoardPostReactionList from "$lib/components/teams/MessageBoardPostReactionList.svelte";
  import PostActionsDropdown from "$lib/components/teams/PostActionsDropdown.svelte";
  import PostPreviewDropdownActions from "$lib/components/teams/PostPreviewDropdownActions.svelte";
  import PostPreviewSubscriptionIndicator from "$lib/components/teams/PostPreviewSubscriptionIndicator.svelte";
  import { usePrefetch } from "$lib/hooks";
  import { wrapApollo } from "$lib/utils";

  interface Props {
    post: NonNullable<QueryResultType<typeof queries.circles.postsInCircle>>[number];
    teamSlug: string;
    fetchNextPage?: () => void;
    expandComments?: boolean;
  }

  const { post, teamSlug, fetchNextPage = () => {}, expandComments = false }: Props = $props();

  const auth = useAuthContext();

  const _postPrefetch = usePrefetch(() => ({
    queries: queries.posts.thisPost({ postId: post.id }),
  }));

  const _commentsPrefetch = usePrefetch(() => ({
    queries: queries.replies.replies({ postId: post.id, limit: 20, dir: "backward" }),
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

<a href={resolve(`/circles/${teamSlug}/conversation/${post.id}`)} class="contents">
  <DropdownContextMenu.Root exclusive>
    <DropdownContextMenu.Area>
      <div
        class="my-4 overflow-hidden rounded-xl border border-muted-foreground border-opacity-[20%] transition-all hover:border-opacity-30"
        class:border-muted-foreground={!expandComments}
        class:border-opacity-30={!expandComments}
        class:hover:border-muted-foreground={!expandComments}
      >
        <div class="mb-4 flex items-center gap-2 p-6 pb-0">
          <Avatar.Root class="size-10">
            <Avatar.Image src={wrapApollo(post.author?.user?.image)} />
            <Avatar.Fallback class="bg-muted-foreground/20 text-sm">
              {post.author?.user?.firstName?.[0]}{post.author?.user?.lastName?.[0]}
            </Avatar.Fallback>
          </Avatar.Root>
          <div class="flex flex-col gap-1">
            <p class="tracking-tigher leading-none">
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
          <div class="ml-auto flex items-center gap-2">
            <Timestamp time={post.createdAt} />
            <PostPreviewSubscriptionIndicator postId={post.id} />
            <PostActionsDropdown postId={post.id} {teamSlug} />
          </div>
        </div>

        <MaybeStaticContent
          content={post.title as unknown as JSONContent}
          type="title"
          editable={false}
          config={{
            autofocus: false,
            disableDefaultExtensions: true,
          }}
          class="mb-2 px-6 text-3xl font-semibold"
        />
        <div
          class="max-h-[150px] overflow-hidden"
          class:-mb-10={tiptapOverflowing}
          bind:this={contentContainer}
        >
          <MaybeStaticContent
            content={post.content as unknown as JSONContent}
            type="posts"
            editable={false}
            config={{
              autofocus: false,
            }}
            class={cn("pointer-events-none relative mb-6 overflow-hidden px-6", {
              "after:absolute after:inset-0 after:h-full after:w-full after:bg-gradient-to-b after:from-transparent after:from-[0px] after:to-card after:to-[100px] after:content-['']":
                tiptapOverflowing,
            })}
          />
        </div>

        <div class="relative flex flex-wrap items-center gap-2 px-6" class:mb-6={!expandComments}>
          <MessageBoardPostActions {post} {teamSlug} />
          {#if post?.commentCount > 0}
            <HighCommenters {post} />
          {/if}
          {#if post?.reactions?.length > 0}
            <MessageBoardPostReactionList {post} />
          {/if}
        </div>
      </div>
    </DropdownContextMenu.Area>
    <PostPreviewDropdownActions {post} {teamSlug} />
  </DropdownContextMenu.Root>
</a>
