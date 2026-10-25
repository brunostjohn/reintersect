<script module lang="ts">
  import type { StoryPresence } from "$lib/story/types";

  const PRESENCE_TONES: Record<StoryPresence, string> = {
    online: "text-green-500",
    idle: "text-amber-400",
  };
</script>

<script lang="ts">
  interface Props {
    presence: StoryPresence;
  }

  const { presence }: Props = $props();
</script>

<span
  class="pointer-events-none absolute left-[calc(85%_-_max(4px,15%)_+_max(1.5px,3.5%))] top-[calc(85%_-_max(4px,15%)_+_max(1.5px,3.5%))] flex size-[calc(2_*_max(4px,15%)_-_2_*_max(1.5px,3.5%))]"
  data-presence-dot=""
  data-presence={presence}
>
  <svg
    viewBox="0 0 10 10"
    aria-hidden="true"
    class={["size-full shrink-0 fill-current", PRESENCE_TONES[presence]]}
  >
    {#if presence === "online"}
      <circle cx="5" cy="5" r="5" />
    {:else}
      <path d="M5.3 0.01A5 5 0 1 1 0.01 5.3A3.75 3.75 0 0 0 5.3 0.01Z" />
    {/if}
  </svg>
</span>
