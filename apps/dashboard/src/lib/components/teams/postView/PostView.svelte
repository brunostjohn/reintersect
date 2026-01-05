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

  interface Props {
    post: NonNullable<QueryResultType<typeof queries.posts.thisPost>>;
    teamSlug: string;
  }

  const { post, teamSlug }: Props = $props();
</script>

<Header {post} {teamSlug} />

<div class="flex flex-col gap-6 p-8 pt-4">
  <Author {post} />

  <Tiptap
    json={post.title as unknown as JSONContent}
    type="title"
    editable={false}
    autofocus={false}
    disableDefaultExtensions
    class="text-3xl font-semibold"
  />

  <Tiptap json={post.content as JSONContent} editable={false} autofocus={false} type="posts" />

  <div class="flex flex-wrap items-center gap-2">
    <ReactionList {post} />
    <Actions {post} {teamSlug} />
  </div>

  <Separator />

  <Replies {post} {teamSlug} />

  <CreateNewPostReply {post} />
</div>
