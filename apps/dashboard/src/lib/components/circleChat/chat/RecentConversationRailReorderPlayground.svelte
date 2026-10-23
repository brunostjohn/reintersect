<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { SHEET_CARDS } from "$lib/components/circleChat/primitives/sheetStoryFixtures";
  import RecentConversationRail from "./RecentConversationRail.svelte";

  interface Props {
    theme: StoryTheme;
  }

  const { theme }: Props = $props();

  let arrivals = $state(0);
  let cards = $state([
    ...SHEET_CARDS,
    ...SHEET_CARDS.slice(0, 3).map((card) => ({ ...card, postId: `${card.postId}-older` })),
  ]);

  const addConversation = () => {
    const [template] = SHEET_CARDS;
    if (!template) return;

    arrivals += 1;
    const postId = `new-conversation-${arrivals}`;
    cards = [
      ...cards.slice(1),
      {
        ...template,
        postId,
        href: `#${postId}`,
        title: `New conversation ${arrivals}`,
        whereStands: "A new conversation just arrived in the circle.",
        messageCount: 1,
        lastMessageAt: Date.now(),
      },
    ];
  };
</script>

<PrimitiveStoryFrame {theme}>
  <button
    type="button"
    class="w-fit rounded-sm border border-border px-2 py-1 text-xs"
    data-reorder-data=""
    onclick={() => (cards = [...cards].reverse())}
  >
    Reverse data order
  </button>
  <button
    type="button"
    class="w-fit rounded-sm border border-border px-2 py-1 text-xs"
    onclick={() => (cards = [...cards.slice(1), ...cards.slice(0, 1)])}
  >
    New activity
  </button>
  <button
    type="button"
    class="w-fit rounded-sm border border-border px-2 py-1 text-xs"
    onclick={addConversation}
  >
    New conversation
  </button>
  <RecentConversationRail {cards} onopen={() => {}} />
</PrimitiveStoryFrame>
