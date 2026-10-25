<script module lang="ts">
  import type { ShellDisplay } from "$lib/components/replica/types";

  const SHELL: ShellDisplay = { circle: "product", lens: "chat", lensProgress: 1 };
</script>

<script lang="ts">
  import type { CallsState } from "./types";
  import CallRoom from "$lib/components/replica/calls/CallRoom.svelte";
  import ChatView from "$lib/components/replica/chat/ChatView.svelte";
  import { callEntry } from "$lib/components/replica/chat/entries";
  import ReplicaRoot from "$lib/components/replica/ReplicaRoot.svelte";
  import AppShell from "$lib/components/replica/shell/AppShell.svelte";
  import { PRODUCT_COMPOSER } from "$lib/components/scenes/decision/product-chat";
  import { CALL } from "$lib/story/fixtures";
  import { CALLS_HISTORY } from "./chat";

  interface Props {
    state: CallsState;
    compact: boolean;
    elapsedMs: number;
  }

  const { state, compact, elapsedMs }: Props = $props();

  const history = $derived(
    compact ? CALLS_HISTORY[state.checklist].recent : CALLS_HISTORY[state.checklist].full,
  );
  const entries = $derived([...history, callEntry(CALL.id, state.card)]);
</script>

<div class="h-full w-full" style:opacity={state.dim < 1 ? state.dim : undefined}>
  <ReplicaRoot {compact}>
    <AppShell shell={SHELL} {compact} topbar={state.view !== "room"}>
      {#if state.view === "room"}
        <CallRoom stage={state.stage} panel={state.panel} {compact} {elapsedMs} />
      {:else}
        <ChatView {entries} composer={PRODUCT_COMPOSER} {compact} {elapsedMs} />
      {/if}
    </AppShell>
  </ReplicaRoot>
</div>
