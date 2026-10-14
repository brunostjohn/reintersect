<script lang="ts">
  import type { Snippet } from "svelte";
  import type { CircleChatView } from "./types";
  import { provideChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";

  interface Props {
    slug: string;
    view: CircleChatView;
    conversationId?: string;
    children: Snippet;
  }

  const { slug, view, conversationId, children }: Props = $props();

  provideChatInteraction({ teamId: () => `team-${slug}`, teamSlug: () => slug });
</script>

<section
  data-testid="circle-shell"
  data-slug={slug}
  data-view={view}
  data-conversation={conversationId}
>
  {@render children()}
</section>
