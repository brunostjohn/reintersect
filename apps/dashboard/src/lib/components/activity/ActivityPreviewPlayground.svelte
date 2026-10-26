<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { ActivityEntry } from "./types";
  import { COMPLETE, setStoryZero } from "$lib/components/agents/storyZero";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import ActivityPreview from "./ActivityPreview.svelte";

  interface Props {
    entry: ActivityEntry;
    theme?: StoryTheme;
  }

  const { entry, theme }: Props = $props();

  setStoryZero(() => ({ current: undefined, details: COMPLETE }));
</script>

{#snippet none()}
  <span hidden></span>
{/snippet}

<PrimitiveStoryFrame {theme} width="main">
  <div class="@container/activity flex h-[640px] w-full flex-col bg-background">
    <ActivityPreview
      {entry}
      slots={{ reason: none, agentReason: none, actions: none, leading: none }}
      ondelete={() => undefined}
    />
  </div>
</PrimitiveStoryFrame>
