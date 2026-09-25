<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import type { JSONContent } from "@tiptap/core";
  import { m } from "@reintersect/copy/messages";
  import { appStreamsPath, conversationPath } from "@reintersect/effect/schema";
  import { MaybeStaticContent, READ_ONLY_TITLE_CONFIG } from "@reintersect/tiptap-svelte";
  import { Breadcrumb } from "@reintersect/ui";

  interface Props {
    post: NonNullable<QueryResultType<typeof queries.posts.thisPost>>;
    teamSlug: string;
    ref?: HTMLDivElement;
  }

  let { post, teamSlug, ref = $bindable() }: Props = $props();
</script>

<div
  class="mx-auto flex max-w-screen-xl p-4 pb-0 sm:p-6 sm:pb-1 lg:p-8 lg:pb-2 lg:pt-2"
  bind:this={ref}
>
  <div class="relative w-full min-w-0">
    <Breadcrumb.Root class="mx-auto max-w-screen-xl overflow-hidden">
      <Breadcrumb.List class="flex-nowrap overflow-hidden lg:min-h-10 lg:items-center">
        <Breadcrumb.Item class="shrink-0">
          <Breadcrumb.Link href={`/circles/${teamSlug}`}>
            <p>{post.team?.emoji} {post.team?.name}</p>
          </Breadcrumb.Link>
        </Breadcrumb.Item>
        <Breadcrumb.Separator class="shrink-0" />
        {#if post.appStreamId}
          <Breadcrumb.Item class="shrink-0">
            <Breadcrumb.Link href={appStreamsPath({ teamSlug, streamId: post.appStreamId })}>
              {m.common_labels_apps()}
            </Breadcrumb.Link>
          </Breadcrumb.Item>
          <Breadcrumb.Separator class="shrink-0" />
        {/if}
        <Breadcrumb.Item class="min-w-0 flex-1">
          <Breadcrumb.Link
            href={conversationPath({ postId: post.id, teamSlug })}
            class="block min-w-0 overflow-hidden"
          >
            <MaybeStaticContent
              content={post.title as JSONContent}
              memoKey={`${post.id}:title:${post.updatedAt}`}
              type="title"
              config={READ_ONLY_TITLE_CONFIG}
              class="breadcrumb-title-content min-w-0 overflow-hidden"
            />
          </Breadcrumb.Link>
        </Breadcrumb.Item>
      </Breadcrumb.List>
    </Breadcrumb.Root>
  </div>
</div>

<style>
  :global(.breadcrumb-title-content .tiptapEditor),
  :global(.breadcrumb-title-content .tiptapEditor p) {
    min-width: 0;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    text-wrap: nowrap;
    white-space: nowrap;
  }
</style>
