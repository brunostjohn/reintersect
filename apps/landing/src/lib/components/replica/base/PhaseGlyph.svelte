<script module lang="ts">
  import type { LucideIconId } from "$lib/components/Icon.svelte";
  import type { StoryPhase } from "$lib/story/types";

  const PHASE_ICONS: Record<StoryPhase, LucideIconId> = {
    discussing: "message-circle",
    waiting: "hourglass",
    agreed: "handshake",
    decided: "gavel",
    doing: "contrast",
    done: "circle-check",
    quiet: "circle-dashed",
  };

  const PHASE_TONES: Record<StoryPhase, string> = {
    discussing: "text-muted-foreground",
    waiting: "text-amber-600 dark:text-amber-400",
    agreed: "text-emerald-600 dark:text-emerald-400",
    decided: "text-emerald-600 dark:text-emerald-400",
    doing: "text-sky-600 dark:text-sky-400",
    done: "text-muted-foreground",
    quiet: "text-muted-foreground/60",
  };
</script>

<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";

  interface Props {
    phase: StoryPhase;
    size?: number;
    class?: string;
  }

  const { phase, size = 14, class: className }: Props = $props();
</script>

<Icon
  id={PHASE_ICONS[phase]}
  {size}
  class={["shrink-0", PHASE_TONES[phase], className]}
  data-phase={phase}
/>
