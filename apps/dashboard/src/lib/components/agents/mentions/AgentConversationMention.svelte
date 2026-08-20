<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import { contentToPlainText, InteractiveMention } from "@reintersect/tiptap-svelte";
  import { queries } from "@reintersect/zero";
  import { useZeroQuery } from "$lib/components/zero";

  interface Props {
    id: string;
  }

  const { id }: Props = $props();

  const postQuery = useZeroQuery(() => queries.posts.thisPost({ postId: id }));
  const post = $derived(postQuery.current);
  const title = $derived(
    post?.title ? contentToPlainText(post.title as JSONContent, "title").trim() : "",
  );
</script>

<InteractiveMention
  {id}
  itemType="post"
  text={title}
  emoji={post?.team?.emoji}
  contextLabel={post?.team?.name}
/>
