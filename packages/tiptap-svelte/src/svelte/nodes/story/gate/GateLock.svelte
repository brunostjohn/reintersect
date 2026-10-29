<script lang="ts">
  import Lock from "@lucide/svelte/icons/lock";
  import { STORY_GATE_LOCK_CLASS, STORY_GATE_LOCK_ICON_CLASS } from "#svelte/nodes/story/visual.ts";

  interface Props {
    label: string;
    triggerProps?: Record<string, unknown>;
  }

  const { label, triggerProps }: Props = $props();
</script>

<span
  {...triggerProps}
  class={STORY_GATE_LOCK_CLASS}
  contenteditable="false"
  role="img"
  aria-label={label}
  data-story-gate-lock=""
  data-rei-copy-ignore
  data-anchor-skip=""
  ><Lock class={STORY_GATE_LOCK_ICON_CLASS} aria-hidden="true" /></span
>
