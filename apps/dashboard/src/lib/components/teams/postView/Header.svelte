<script lang="ts">
  import { Breadcrumb } from "@reintersect/ui";
  import type { ThisPostResult } from "@reintersect/backend/zeroSchema";
  import { Tiptap } from "@reintersect/ui/tiptap";
  import type { JSONContent } from "@tiptap/core";
  import ProgressiveBlur from "$lib/components/ProgressiveBlur.svelte";

  interface Props {
    post: NonNullable<ThisPostResult>;
    teamSlug: string;
  }

  const { post, teamSlug }: Props = $props();
</script>

<div class="sticky top-0 z-10">
  <div class="relative h-full w-full p-4 px-8">
    <ProgressiveBlur position="top" height="150%" />

    <Breadcrumb.Root class="relative z-30">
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
