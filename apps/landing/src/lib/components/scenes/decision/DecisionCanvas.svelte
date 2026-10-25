<script lang="ts">
  import type { ShellDisplay } from "$lib/components/replica/types";
  import type { DecisionState } from "./types";
  import ChatView from "$lib/components/replica/chat/ChatView.svelte";
  import ConversationPane from "$lib/components/replica/pane/ConversationPane.svelte";
  import ReplicaRoot from "$lib/components/replica/ReplicaRoot.svelte";
  import AppShell from "$lib/components/replica/shell/AppShell.svelte";
  import { PANE_PEOPLE, PRODUCT_COMPOSER } from "./product-chat";

  interface Props {
    state: DecisionState;
    compact: boolean;
    elapsedMs: number;
  }

  const { state, compact, elapsedMs }: Props = $props();

  const shell = $derived<ShellDisplay>({
    circle: "product",
    lens: "chat",
    lensProgress: 1,
    paneProgress: state.paneProgress,
  });
  const history = $derived(compact ? state.history.recent : state.history.full);
  const entries = $derived([...history, ...state.moment]);
</script>

{#snippet paneView()}
  {#if state.pane}
    <ConversationPane display={state.pane} people={PANE_PEOPLE} {compact} viewer="maya" />
  {/if}
{/snippet}

<ReplicaRoot {compact}>
  <AppShell {shell} {compact} pane={state.pane ? paneView : undefined}>
    <ChatView {entries} nudge={state.nudge} composer={PRODUCT_COMPOSER} {compact} {elapsedMs} />
  </AppShell>
</ReplicaRoot>
