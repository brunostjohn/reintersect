<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { conversationTitleLabel, InteractiveMention } from "@reintersect/tiptap-svelte";
  import Skeleton from "@reintersect/ui/components/Skeleton";
  import { queries } from "@reintersect/zero";
  import { useZeroQuery } from "$lib/components/zero";

  interface Props {
    id: string;
  }

  const { id }: Props = $props();

  const postQuery = useZeroQuery(() => queries.posts.reference({ postId: id }));
  const agentQuery = useZeroQuery(() => queries.ai.conversation({ id }));
  const post = $derived(postQuery.current);
  const agent = $derived(agentQuery.current);
  const title = $derived(conversationTitleLabel(post, ""));
</script>

{#if !post && agent}
  <InteractiveMention
    {id}
    itemType="agentConversation"
    text={agent.title ?? m.mentions_type_agent_conversation()}
  />
{:else if !post && (postQuery.loading || agentQuery.loading)}
  <Skeleton tag="span" class="inline-block h-[1em] w-24 align-middle" aria-hidden="true" />
{:else if !post && agentQuery.error && !postQuery.error}
  <InteractiveMention {id} itemType="agentConversation" text="" />
{:else}
  <InteractiveMention
    {id}
    itemType="post"
    text={title}
    emoji={post?.team?.emoji}
    contextLabel={post?.team?.name}
  />
{/if}
