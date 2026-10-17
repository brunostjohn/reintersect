<script lang="ts">
  import type { ConversationPhase } from "@reintersect/effect/schema";
  import { cn } from "@reintersect/ui/utils";
  import { Option } from "effect";
  import { PHASE_ICONS, PHASE_TONES } from "$lib/components/circleChat/primitives/phases";
  import { STATUS_ICONS, statusIconFrom } from "./statusIcons";

  interface Props {
    phase: ConversationPhase;
    icon: string | null;
    class?: string;
  }

  const { phase, icon, class: className }: Props = $props();

  const Icon = $derived(
    Option.match(statusIconFrom(icon), {
      onNone: () => PHASE_ICONS[phase],
      onSome: (name) => STATUS_ICONS[name].component,
    }),
  );
</script>

<Icon
  class={cn("size-4 shrink-0", PHASE_TONES[phase], className)}
  aria-hidden="true"
  data-status-icon={icon ?? phase}
/>
