<script lang="ts">
  import { Breadcrumb } from "@reintersect/ui";
  import type { queries } from "@reintersect/backend/zero";
  import type { QueryResultType } from "@reintersect/database/zero";
  import { Tiptap } from "@reintersect/ui/tiptap";
  import type { JSONContent } from "@tiptap/core";
  import ProgressiveBlur from "$lib/components/ProgressiveBlur.svelte";

  interface Props {
    post: NonNullable<QueryResultType<typeof queries.posts.thisPost>>;
    teamSlug: string;
    ref?: HTMLDivElement;
  }

  let { post, teamSlug, ref = $bindable() }: Props = $props();
</script>

<div class="sticky top-0 z-10 mx-auto flex max-w-screen-xl" bind:this={ref}>
  <div class="relative w-full py-4">
    <ProgressiveBlur position="top" height="150%" />

    <Breadcrumb.Root class="relative z-30 mx-auto max-w-screen-xl px-8">
      <Breadcrumb.List>
        <Breadcrumb.Item>
          <Breadcrumb.Link href={`/circles/${teamSlug}`}>
            <p>{post.team?.emoji} {post.team?.name}</p>
          </Breadcrumb.Link>
        </Breadcrumb.Item>
        <Breadcrumb.Separator />
        <Breadcrumb.Item>
          <Breadcrumb.Link href={`/circles/${teamSlug}/conversation/${post.id}`}>
            <Tiptap
              json={post.title as unknown as JSONContent}
              type="title"
              editable={false}
              autofocus={false}
              disableDefaultExtensions
              class=""
            />
          </Breadcrumb.Link>
        </Breadcrumb.Item>
      </Breadcrumb.List>
    </Breadcrumb.Root>
  </div>
</div>
