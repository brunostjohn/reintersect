<script lang="ts">
  import type { CallTopicDisplay } from "$lib/components/replica/types";
  import { arrivalStyle } from "$lib/components/replica/base/motion";
  import PhaseMorph from "$lib/components/replica/base/PhaseMorph.svelte";
  import { TARGETS } from "$lib/components/replica/targets";
  import { CONVERSATIONS } from "$lib/story/fixtures";

  interface Props {
    display: CallTopicDisplay;
  }

  const { display }: Props = $props();

  const conversation = $derived(CONVERSATIONS[display.topic.conversation]);
  const from = $derived(display.from ?? "discussing");
</script>

<span
  class="flex min-w-0 items-center gap-1.5 origin-left"
  style={arrivalStyle(display.progress)}
  data-demo={TARGETS.callTopic(display.topic.conversation)}
>
  <span
    class="relative inline-flex h-5 min-w-0 max-w-72 shrink items-center gap-1 rounded-sm text-xs font-medium leading-none text-muted-foreground"
  >
    <span class="min-w-0 truncate leading-4">{conversation.title}</span>
  </span>

  <span
    class="relative inline-flex shrink-0 items-center whitespace-nowrap rounded-sm text-xs leading-4 text-muted-foreground"
  >
    <PhaseMorph {from} to={display.topic.phase} progress={display.phaseProgress} />
  </span>
</span>
