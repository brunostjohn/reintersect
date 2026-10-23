<script lang="ts">
  import { queries } from "@reintersect/zero";
  import { page } from "$app/state";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { conversationCard } from "$lib/components/circleChat/cardRows";
  import { CIRCLE_PANE_PARAM } from "$lib/components/circleChat/shell/circleViews";
  import { useZeroQuery } from "$lib/components/zero";
  import { useChatInteraction } from "./chatInteraction.svelte";
  import RecentConversationRail from "./RecentConversationRail.svelte";

  interface Props {
    teamId: string;
    teamSlug: string;
  }

  const { teamId, teamSlug }: Props = $props();

  const auth = useAuthContext();
  const interaction = useChatInteraction();
  const query = useZeroQuery(() =>
    queries.circleChat.conversations({
      teamId,
      tab: "all",
      dir: "backward",
      limit: 12,
    }),
  );
  const cards = $derived(
    (query.stale ? [] : (query.current ?? []))
      .toReversed()
      .map((row) => conversationCard(row, { viewerId: auth.memberId, teamSlug })),
  );
  const state = $derived.by(() => {
    if (cards.length > 0) return "ready";
    if (query.error) return "error";
    if (query.complete && !query.stale) return "empty";
    return "loading";
  });
</script>

{#key `${teamId}:${state}`}
  <RecentConversationRail
    {cards}
    {state}
    onretry={() => query.refetch()}
    selectedId={page.url.searchParams.get(CIRCLE_PANE_PARAM) ?? undefined}
    onopen={(postId) => interaction.openConversation(postId, "recent_rail")}
  />
{/key}
