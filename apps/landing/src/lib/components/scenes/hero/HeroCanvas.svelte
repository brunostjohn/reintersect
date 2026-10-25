<script lang="ts">
  import type { HeroState } from "./types";
  import ChatView from "$lib/components/replica/chat/ChatView.svelte";
  import ConversationsPage from "$lib/components/replica/conversations/ConversationsPage.svelte";
  import ReplicaRoot from "$lib/components/replica/ReplicaRoot.svelte";
  import AppShell from "$lib/components/replica/shell/AppShell.svelte";

  interface Props {
    state: HeroState;
    compact: boolean;
    elapsedMs: number;
  }

  const { state, compact, elapsedMs }: Props = $props();
</script>

{#snippet conversationsPage()}
  <ConversationsPage
    cards={state.board}
    {compact}
    scroll={state.boardScroll}
    display={state.conversations.display}
    menu={state.conversations.menu}
  />
{/snippet}

<ReplicaRoot {compact}>
  <AppShell shell={state.shell} {compact} board={conversationsPage}>
    <ChatView {...state.chat} {compact} {elapsedMs} />
  </AppShell>
</ReplicaRoot>
