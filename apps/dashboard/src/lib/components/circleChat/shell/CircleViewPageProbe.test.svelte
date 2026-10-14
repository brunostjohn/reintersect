<script lang="ts">
  import type { Snippet } from "svelte";
  import type { CircleChatView } from "./types";

  interface Props {
    slug: string;
    view: CircleChatView;
    conversationId?: string;
    children: Snippet;
  }

  const { view, conversationId, children }: Props = $props();
</script>

<div data-testid="circle-view-page" data-view={view} data-conversation={conversationId}>
  {@render children()}
</div>
