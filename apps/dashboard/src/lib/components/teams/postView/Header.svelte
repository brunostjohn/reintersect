<script lang="ts">
  import type { queries } from "@reintersect/backend/zero";
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { JSONContent } from "@tiptap/core";
  import { Tiptap } from "@reintersect/tiptap/svelte";
  import { Breadcrumb } from "@reintersect/ui";

  interface Props {
    post: NonNullable<QueryResultType<typeof queries.posts.thisPost>>;
    teamSlug: string;
    ref?: HTMLDivElement;
  }

  let { post, teamSlug, ref = $bindable() }: Props = $props();
</script>

<div class="mx-auto flex max-w-screen-xl p-4 pb-0 sm:p-6 sm:pb-1 lg:p-8 lg:pb-2" bind:this={ref}>
  <div class="relative w-full">
    <Breadcrumb.Root class="mx-auto max-w-screen-xl">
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
