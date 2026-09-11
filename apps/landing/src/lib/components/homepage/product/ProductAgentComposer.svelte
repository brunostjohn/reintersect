<script lang="ts">
  import type { DemoState } from "./types";
  import Icon from "$lib/components/Icon.svelte";
  import ProductProviderIcon from "./ProductProviderIcon.svelte";

  interface Props {
    state: DemoState;
  }

  const { state: demoState }: Props = $props();

  const settled = $derived(demoState.agentPhase === "complete");
</script>

<section class="demo-agent-composer" aria-label="Message composer">
  <div class="demo-agent-placeholder">Ask anything</div>
  <div class="demo-agent-controls">
    <button type="button" class="demo-agent-add" aria-label="Add attachment">
      <Icon id="plus" aria-hidden="true" />
    </button>
    <button type="button" class="demo-agent-model" aria-label="Selected model">
      <ProductProviderIcon class="size-4 shrink-0" /><span>GPT-5.5</span>
    </button>
    <span class="demo-agent-model-divider" aria-hidden="true"></span>
    <button type="button" class="demo-agent-effort" aria-label="Reasoning effort">High</button>
    <button
      type="button"
      class="demo-agent-send"
      disabled={settled}
      aria-label={settled ? "Send message" : "Stop"}
    >
      <Icon id="arrow-up" aria-hidden="true" style={`opacity:${settled ? 1 : 0}`} />
      <Icon
        id="square"
        aria-hidden="true"
        fill="currentColor"
        style={`opacity:${settled ? 0 : 1}`}
      />
    </button>
  </div>
</section>
