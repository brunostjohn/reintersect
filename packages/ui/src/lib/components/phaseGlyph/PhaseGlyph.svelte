<script lang="ts">
  import type { ConversationPhase } from "@reintersect/effect/schema/circleChat";
  import { cn } from "#lib/utils.js";
  import { PHASE_ICONS, PHASE_TONES } from "./phases";

  interface Props {
    phase: ConversationPhase;
    class?: string;
  }

  const { phase, class: className }: Props = $props();

  const Icon = $derived(PHASE_ICONS[phase]);
</script>

<Icon
  class={cn("size-3.5 shrink-0", PHASE_TONES[phase], className)}
  aria-hidden="true"
  data-phase={phase}
/>
