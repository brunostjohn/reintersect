<script lang="ts">
  import type { PublicChatStatusWire } from "./statusText";
  import { PhaseGlyph } from "@reintersect/ui/phaseGlyph";
  import { publicStatusLabel } from "./statusText";

  interface Props {
    status: PublicChatStatusWire;
  }

  const { status }: Props = $props();
</script>

<span
  class="inline-flex min-w-0 items-center gap-1.5 text-[13px] font-medium leading-5 text-foreground"
  data-testid="public-conversation-status"
  data-phase={status.phase}
>
  <PhaseGlyph phase={status.phase} />
  <span class="min-w-0 truncate">{publicStatusLabel(status)}</span>
</span>
