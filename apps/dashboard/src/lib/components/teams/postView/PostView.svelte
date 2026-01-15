<script lang="ts">
  import type { QueryResultType } from "@rocicorp/zero";
  import { queries } from "@reintersect/backend/zeroSchema";
  import { Separator } from "@reintersect/ui";
  import { Tiptap } from "@reintersect/ui/tiptap";
  import type { JSONContent } from "@tiptap/core";

  import Replies from "./Replies.svelte";
  import ReactionList from "./ReactionList.svelte";
  import Actions from "./Actions.svelte";
  import Header from "./Header.svelte";
  import Author from "./Author.svelte";
  import CreateNewPostReply from "./CreateNewPostReply.svelte";
  import PostActionsDropdown from "../PostActionsDropdown.svelte";
  import { testIdProps } from "$lib/utils";
  import { useAuthContext } from "$lib/components/AuthGuard.svelte";
  import { useTimestamp } from "$lib/hooks";

  interface Props {
    post: NonNullable<QueryResultType<typeof queries.posts.thisPost>>;
    teamSlug: string;
  }

  const { post, teamSlug }: Props = $props();
  const auth = useAuthContext();
  const timestamp = useTimestamp(() => ({
    time: new Date(post.createdAt),
  }));
</script>

<Header {post} {teamSlug} />

<div class="mx-auto flex max-w-screen-xl flex-col gap-6 p-8 pt-4" bind:this={timestamp.element}>
  <div class="flex items-center justify-between">
    <Author {post} />
    <div class="ml-auto flex items-center gap-2">
      <p class="text-muted-foreground text-sm">{timestamp.time}</p>
      {#if post?.author?.user?.id === auth.userId}
        <PostActionsDropdown {...testIdProps("postActions")} postId={post.id} {teamSlug} />
      {/if}
    </div>
  </div>

  <Tiptap
    {...testIdProps("postTitle")}
    json={post.title as unknown as JSONContent}
    type="title"
    editable={false}
    autofocus={false}
    disableDefaultExtensions
    class="text-3xl font-semibold"
  />

  <Tiptap
    {...testIdProps("postContent")}
    json={post.content as JSONContent}
    editable={false}
    autofocus={false}
    type="posts"
  />

  <div class="flex flex-wrap items-center gap-2">
    <ReactionList {post} />
    <Actions {post} {teamSlug} />
  </div>

  <Separator />

  <Replies {post} {teamSlug} />

  <CreateNewPostReply {post} />
</div>
