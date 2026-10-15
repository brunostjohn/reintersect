<script lang="ts">
  import type { PanePlacement } from "$lib/components/circleChat/pane/ConversationPaneLayout.svelte";
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { PaneStoryCard } from "./correctionStoryFixtures";
  import { COMPLETE } from "$lib/components/agents/storyZero";
  import ChatStoryProvider from "$lib/components/circleChat/chat/ChatStoryProvider.svelte";
  import PaneHeader from "$lib/components/circleChat/pane/PaneHeader.svelte";
  import { storyReadOnlyConnection } from "$lib/components/circleChat/pane/paneStoryPosts";
  import {
    CORRECTIONS_TEAM,
    CORRECTIONS_VIEWER,
    correctionsLongStatusView,
    correctionsReplicaView,
    correctionsView,
    PANE_CARDS,
    PANE_DECISIONS,
  } from "./correctionStoryFixtures";

  interface Props {
    card?: PaneStoryCard;
    placement?: PanePlacement;
    theme?: StoryTheme;
    pickerServerDelayMs?: number;
    loading?: boolean;
    readOnly?: boolean;
    title?: string;
    renameFails?: boolean;
  }

  const {
    card = "doing",
    placement = "side",
    theme,
    pickerServerDelayMs,
    loading = false,
    readOnly = false,
    title,
    renameFails = false,
  }: Props = $props();

  const pickerServer = { requested: false };
  let pickerServerAnswered = $state(false);

  const viewFor = (queryName: string | undefined, args: unknown) => {
    if (queryName === "connect.forCircle" && readOnly) {
      return { current: storyReadOnlyConnection, details: COMPLETE };
    }
    if (card === "longStatus") return correctionsLongStatusView(queryName, args);

    const waiting =
      pickerServerDelayMs !== undefined &&
      !pickerServerAnswered &&
      queryName === "circleChat.conversations";

    if (!waiting) return correctionsView(queryName, args);

    if (!pickerServer.requested) {
      pickerServer.requested = true;
      setTimeout(() => {
        pickerServerAnswered = true;
      }, pickerServerDelayMs);
    }

    return correctionsReplicaView(queryName, args);
  };
</script>

<ChatStoryProvider
  {viewFor}
  mutate={renameFails ? () => Promise.reject(new Error("Rename rejected")) : undefined}
  memberId={CORRECTIONS_VIEWER}
  team={CORRECTIONS_TEAM}
  {theme}
  width="main"
>
  <div
    class="ml-auto flex h-[420px] w-full max-w-[420px] flex-col overflow-hidden border-l border-border/70 bg-background max-md:max-w-none max-md:border-l-0"
    data-conversation-menu-story={card}
  >
    <PaneHeader
      card={loading ? null : { ...PANE_CARDS[card], title: title ?? PANE_CARDS[card].title }}
      decision={PANE_DECISIONS[card]}
      postId={PANE_CARDS[card].postId}
      teamId={CORRECTIONS_TEAM.id}
      teamSlug={CORRECTIONS_TEAM.slug}
      {placement}
      onclose={() => undefined}
      onjump={() => undefined}
    />
  </div>
</ChatStoryProvider>
