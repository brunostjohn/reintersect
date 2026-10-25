<script lang="ts">
  import type { ShellDisplay } from "$lib/components/replica/types";
  import type { RemembersState } from "./types";
  import ChatView from "$lib/components/replica/chat/ChatView.svelte";
  import ReplicaRoot from "$lib/components/replica/ReplicaRoot.svelte";
  import AppShell from "$lib/components/replica/shell/AppShell.svelte";
  import { PRODUCT_COMPOSER } from "$lib/components/scenes/decision/product-chat";

  interface Props {
    state: RemembersState;
    compact: boolean;
    elapsedMs: number;
  }

  const { state, compact, elapsedMs }: Props = $props();

  const shell: ShellDisplay = { circle: "product", lens: "chat", lensProgress: 1, viewer: "priya" };

  const history = $derived(compact ? state.history.recent : state.history.full);
  const entries = $derived([...history, ...state.moment]);
</script>

<ReplicaRoot {compact}>
  <AppShell {shell} {compact}>
    <ChatView {entries} composer={PRODUCT_COMPOSER} {compact} {elapsedMs} viewer="priya" />
  </AppShell>
</ReplicaRoot>
