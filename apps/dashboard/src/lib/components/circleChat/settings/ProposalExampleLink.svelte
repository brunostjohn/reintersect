<script lang="ts">
  import { conversationPath } from "@reintersect/effect/schema";
  import { queries } from "@reintersect/zero";
  import { useZeroQuery } from "$lib/components/zero";

  interface Props {
    teamId: string;
    teamSlug: string;
    postId: string;
  }

  const { teamId, teamSlug, postId }: Props = $props();

  const conversationQuery = useZeroQuery(() => queries.circleChat.conversation({ teamId, postId }));

  const title = $derived(
    conversationQuery.current?.id === postId ? conversationQuery.current.titleText.trim() : "",
  );
</script>

{#if title.length > 0}
  <li>
    <a
      href={conversationPath({ postId, teamSlug })}
      class="rounded-sm text-[13px] text-muted-foreground underline decoration-border underline-offset-[3px] transition-colors hover:text-foreground hover:decoration-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {title}
    </a>
  </li>
{/if}
