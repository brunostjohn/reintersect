<script lang="ts">
  import type { ConversationsFilters } from "./conversationsFilters";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { useChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
  import { openPaneConversationId, paneHref } from "$lib/components/circleChat/pane/paneUrls";
  import { useCircleChatSurface } from "$lib/components/circleChat/shell/circleChatSurface.svelte";
  import CircleConversationsView from "./CircleConversationsView.svelte";
  import { conversationsFiltersFrom, conversationsFiltersUrl } from "./conversationsFilters";

  interface Props {
    teamSlug: string;
  }

  const { teamSlug }: Props = $props();

  const surface = useCircleChatSurface();
  const interaction = useChatInteraction();

  const filters = $derived(conversationsFiltersFrom(page.url.searchParams));
  const selectedId = $derived(openPaneConversationId(page));

  const hrefFor = (postId: string) =>
    paneHref({ url: page.url, teamSlug, postId, canonical: false });

  const applyFilters = (next: ConversationsFilters) => {
    void goto(conversationsFiltersUrl(page.url, next), {
      keepFocus: true,
      noScroll: true,
      replaceState: true,
    });
  };
</script>

{#if surface.teamId}
  <CircleConversationsView
    teamId={surface.teamId}
    {teamSlug}
    {filters}
    {selectedId}
    {hrefFor}
    onopen={(postId) => interaction.openConversation(postId, "conversations_list")}
    onfilters={applyFilters}
  />
{/if}
