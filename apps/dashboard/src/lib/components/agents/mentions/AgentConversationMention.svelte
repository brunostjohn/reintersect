<script lang="ts">
  import { conversationTitleLabel, InteractiveMention } from "@reintersect/tiptap-svelte";
  import { queries } from "@reintersect/zero";
  import { useZeroQuery } from "$lib/components/zero";

  interface Props {
    id: string;
  }

  const { id }: Props = $props();

  const postQuery = useZeroQuery(() => queries.posts.thisPost({ postId: id }));
  const post = $derived(postQuery.current);
  const title = $derived(conversationTitleLabel(post, ""));
</script>

<InteractiveMention
  {id}
  itemType="post"
  text={title}
  emoji={post?.team?.emoji}
  contextLabel={post?.team?.name}
/>
