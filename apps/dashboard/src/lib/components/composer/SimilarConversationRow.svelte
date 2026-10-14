<script lang="ts">
  import type { SimilarConversationHit } from "$lib/components/composer/similarConversationsQuery";
  import { resolve } from "$app/paths";
  import { conversationHitTitle } from "$lib/search/conversationHit";

  interface Props {
    hit: SimilarConversationHit;
    onOpen: (event: MouseEvent) => void;
  }

  const { hit, onOpen }: Props = $props();

  const href = $derived(resolve(`/circles/${hit.circle.slug}/conversation/${hit.id}`));
</script>

<a
  {href}
  onclick={onOpen}
  class="flex min-w-0 items-center gap-2 rounded-lg bg-muted/50 px-2 py-2.5 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
>
  <span class="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
    {hit.circle.emoji}
    {hit.circle.name}
  </span>
  <span class="truncate text-sm text-foreground">
    {conversationHitTitle(hit)}
  </span>
</a>
