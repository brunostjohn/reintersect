<script lang="ts">
  import type { PublicChatStatusWire } from "./statusText";
  import { PHASE_ICONS, PHASE_TONES } from "./phaseGlyphs";
  import { publicStatusLabel } from "./statusText";

  interface Props {
    status: PublicChatStatusWire;
  }

  const { status }: Props = $props();

  const Icon = $derived(PHASE_ICONS[status.phase]);
</script>

<span
  class="inline-flex min-w-0 items-center gap-1.5 text-[13px] font-medium leading-5 text-foreground"
  data-testid="public-conversation-status"
  data-phase={status.phase}
>
  <Icon class={["size-3.5 shrink-0", PHASE_TONES[status.phase]]} aria-hidden="true" />
  <span class="min-w-0 truncate">{publicStatusLabel(status)}</span>
</span>
