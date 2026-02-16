<script lang="ts">
  import type { QueryResultType } from "@rocicorp/zero";
  import { queries } from "@reintersect/backend/zero";
  import { Separator, Timestamp } from "@reintersect/ui";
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
  import { DropdownContextMenu } from "@reintersect/ui";
  import PostPreviewDropdownActions from "../PostPreviewDropdownActions.svelte";
  import { MaybeStaticContent } from "@reintersect/ui/tiptap";

  interface Props {
    post: NonNullable<QueryResultType<typeof queries.posts.thisPost>>;
    teamSlug: string;
  }

  const { post, teamSlug }: Props = $props();
</script>

<Header {post} {teamSlug} />

<div class="mx-auto flex max-w-screen-xl flex-col gap-6 p-8 pt-4">
  <div class="flex items-center justify-between">
    <Author {post} />
    <div class="ml-auto flex items-center gap-2">
      <Timestamp time={post.createdAt} />
      <DropdownContextMenu.Root exclusive>
        <DropdownContextMenu.Area>
          <PostActionsDropdown {...testIdProps("postActions")} postId={post.id} {teamSlug} />
        </DropdownContextMenu.Area>
        <PostPreviewDropdownActions {post} {teamSlug} />
      </DropdownContextMenu.Root>
    </div>
  </div>

  <MaybeStaticContent
    {...testIdProps("postTitle")}
    content={post.title as unknown as JSONContent}
    type="title"
    editable={false}
    config={{
      autofocus: false,
      disableDefaultExtensions: true,
    }}
    class="text-3xl font-semibold"
  />

  <MaybeStaticContent
    {...testIdProps("postContent")}
    content={post.content as JSONContent}
    editable={false}
    config={{
      autofocus: false,
    }}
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
