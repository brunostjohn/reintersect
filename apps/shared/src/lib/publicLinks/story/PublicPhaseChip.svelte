<script lang="ts">
  import type { PublicChatPhase } from "$lib/publicLinks/conversation/statusText";
  import { PhaseGlyph } from "@reintersect/ui/phaseGlyph";
  import { phaseLabel } from "$lib/publicLinks/conversation/statusText";

  interface Props {
    phase: PublicChatPhase;
  }

  const { phase }: Props = $props();
</script>

<span
  class="inline-flex min-w-0 items-center gap-1.5 text-[13px] font-medium leading-5 text-foreground"
  data-testid="public-story-phase"
  data-phase={phase}
>
  <PhaseGlyph {phase} />
  <span class="min-w-0 truncate">{phaseLabel(phase)}</span>
</span>
