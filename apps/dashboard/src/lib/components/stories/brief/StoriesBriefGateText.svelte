<script lang="ts">
  import type { StoryGate } from "@reintersect/effect/schema";
  import { storyHistoryGateText } from "$lib/components/stories/aside/storyHistoryGate";
  import { useStoryGateLabel } from "$lib/components/stories/document/storyGateLabels.svelte";

  interface Props {
    gate: StoryGate;
  }

  const { gate }: Props = $props();

  const label = useStoryGateLabel(() => gate);

  const text = $derived(storyHistoryGateText(label.current));
</script>

<span class="block" data-brief-gate={gate}>{text}</span>
