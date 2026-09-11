<script lang="ts">
  import type { ReactionEmoji } from "./reaction-palettes";
  import Icon from "$lib/components/Icon.svelte";
  import { entranceRise } from "./entrance";
  import { reactionBorder, reactionCountColour } from "./reaction-palettes";

  interface Props {
    emoji: ReactionEmoji;
    reveal: number;
  }

  const { emoji, reveal }: Props = $props();
</script>

<div
  class="demo-agent-reaction"
  data-demo="agent-reaction"
  style:grid-template-rows={`${reveal}fr`}
  style:opacity={reveal}
>
  <div class="demo-reaction-chips" style:transform={entranceRise(reveal)}>
    <button
      type="button"
      class="demo-agent-reaction-chip"
      style:--reaction-border={reactionBorder(emoji)}
      style:--reaction-count={reactionCountColour(emoji)}
      aria-label="Partying face reaction"
    >
      <span class="demo-agent-reaction-inner">
        <span class="demo-agent-reaction-emoji">{emoji}</span>
        <span class="demo-agent-reaction-count">1</span>
      </span>
    </button>
    <button type="button" class="demo-reaction-picker" aria-label="Add a reaction">
      <Icon id="smile-plus" size={16} />
    </button>
  </div>
</div>
