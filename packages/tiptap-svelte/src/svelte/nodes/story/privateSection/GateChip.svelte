<script lang="ts">
  import Lock from "@lucide/svelte/icons/lock";
  import { m } from "@reintersect/copy/messages";
  import {
    STORY_PRIVATE_LOCK_CLASS,
    STORY_PRIVATE_LOCK_ICON_CLASS,
    STORY_PRIVATE_LOCK_INTERACTIVE_CLASS,
    STORY_PRIVATE_LOCK_PLACEMENT_CLASS,
  } from "#svelte/nodes/story/visual.ts";

  interface Props {
    text: string | undefined;
    triggerProps?: Record<string, unknown>;
  }

  const { text, triggerProps }: Props = $props();

  const lockLabel = $derived(text ?? m.editor_stories_gate_private());
</script>

{#if triggerProps}
  <button
    {...triggerProps}
    type="button"
    class={[
      STORY_PRIVATE_LOCK_CLASS,
      STORY_PRIVATE_LOCK_PLACEMENT_CLASS,
      STORY_PRIVATE_LOCK_INTERACTIVE_CLASS,
    ]}
    contenteditable="false"
    aria-label={lockLabel}
    data-story-private-lock=""
    data-story-gate-chip=""
    data-rei-copy-ignore
    data-anchor-skip=""
  >
    <Lock class={STORY_PRIVATE_LOCK_ICON_CLASS} aria-hidden="true" />
  </button>
{:else}
  <span
    class={[STORY_PRIVATE_LOCK_CLASS, STORY_PRIVATE_LOCK_PLACEMENT_CLASS]}
    contenteditable="false"
    role="img"
    aria-label={lockLabel}
    data-story-private-lock=""
    data-story-gate-chip=""
    data-rei-copy-ignore
    data-anchor-skip=""
  >
    <Lock class={STORY_PRIVATE_LOCK_ICON_CLASS} aria-hidden="true" />
  </span>
{/if}
