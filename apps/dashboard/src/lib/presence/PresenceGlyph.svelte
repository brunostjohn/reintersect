<script module lang="ts">
  import type { PresenceChoice } from "./types";

  const PRESENCE_TONES = {
    online: "text-green-500",
    idle: "text-amber-500 dark:text-amber-400",
    dnd: "text-red-500",
    invisible: "text-muted-foreground",
  } satisfies Record<PresenceChoice, string>;
</script>

<script lang="ts">
  import { cn } from "@reintersect/ui/utils";

  interface Props {
    presence: PresenceChoice;
    class?: string;
  }

  const { presence, class: className }: Props = $props();
</script>

<svg
  viewBox="0 0 10 10"
  aria-hidden="true"
  data-presence-glyph={presence}
  class={cn("shrink-0 fill-current", PRESENCE_TONES[presence], className)}
>
  {#if presence === "online"}
    <circle cx="5" cy="5" r="5" />
  {:else if presence === "idle"}
    <path d="M5.3 0.01A5 5 0 1 1 0.01 5.3A3.75 3.75 0 0 0 5.3 0.01Z" />
  {:else if presence === "dnd"}
    <path
      fill-rule="evenodd"
      d="M5 0a5 5 0 1 0 0 10A5 5 0 1 0 5 0ZM3.25 3.75h3.5a1.25 1.25 0 0 1 0 2.5h-3.5a1.25 1.25 0 0 1 0-2.5Z"
    />
  {:else}
    <path
      fill-rule="evenodd"
      d="M5 0a5 5 0 1 0 0 10A5 5 0 1 0 5 0Zm0 2.25a2.75 2.75 0 1 0 0 5.5 2.75 2.75 0 1 0 0-5.5Z"
    />
  {/if}
</svg>
