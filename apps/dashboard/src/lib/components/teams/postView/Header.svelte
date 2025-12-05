<script lang="ts">
  import { Breadcrumb } from "@reintersect/ui";
  import type { ThisPostResult } from "@reintersect/backend/zeroSchema";
  import { Tiptap } from "@reintersect/ui/tiptap";
  import type { JSONContent } from "@tiptap/core";

  interface Props {
    post: NonNullable<ThisPostResult>;
    teamSlug: string;
  }

  const { post, teamSlug }: Props = $props();
</script>

<div
  class="bg-muted/30 sticky top-0 z-10 p-4 px-8 backdrop-blur-lg backdrop-brightness-75 backdrop-saturate-150"
>
  <Breadcrumb.Root>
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
