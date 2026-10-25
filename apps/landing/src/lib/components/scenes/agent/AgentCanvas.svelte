<script lang="ts">
  import type { ShellDisplay } from "$lib/components/replica/types";
  import type { AgentState } from "./types";
  import AgentChat from "$lib/components/replica/agent/AgentChat.svelte";
  import ChatView from "$lib/components/replica/chat/ChatView.svelte";
  import ReplicaRoot from "$lib/components/replica/ReplicaRoot.svelte";
  import AppShell from "$lib/components/replica/shell/AppShell.svelte";
  import { PRODUCT_COMPOSER } from "$lib/components/scenes/decision/product-chat";
  import { RUN } from "$lib/story/fixtures";
  import { AGENT_START_TARGET, AGENT_THREAD_TARGET } from "./timeline";

  interface Props {
    state: AgentState;
    compact: boolean;
    elapsedMs: number;
  }

  const { state, compact, elapsedMs }: Props = $props();

  const shell: ShellDisplay = { circle: "product", lens: "chat", lensProgress: 1 };

  const history = $derived(compact ? state.history.recent : state.history.full);
  const entries = $derived([...history, ...state.moment]);
</script>

{#snippet agentView()}
  {#if state.agentOpen > 0}
    <div class="absolute inset-0" style:opacity={state.agentOpen}>
      <AgentChat
        run={RUN}
        reveal={state.reveal}
        chainOpen={state.chainOpen}
        elapsedMs={state.agentElapsedMs}
        {compact}
      />
      <span
        class={[
          "pointer-events-none absolute inset-x-0 bottom-0 mx-auto max-w-3xl",
          compact ? "h-[160px]" : "h-[320px]",
        ]}
        data-demo={AGENT_START_TARGET}
      ></span>
      <span
        class={[
          "pointer-events-none absolute inset-x-0 mx-auto max-w-3xl",
          compact ? "bottom-0 h-[160px]" : "bottom-[196px] h-[480px]",
        ]}
        data-demo={AGENT_THREAD_TARGET}
      ></span>
    </div>
  {/if}
{/snippet}

<ReplicaRoot {compact}>
  <AppShell {shell} {compact} overlay={agentView}>
    <ChatView {entries} composer={PRODUCT_COMPOSER} {compact} {elapsedMs} />
  </AppShell>
</ReplicaRoot>
