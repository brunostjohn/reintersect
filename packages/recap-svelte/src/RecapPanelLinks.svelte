<script lang="ts">
  import type { RecapListView } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";

  interface Props {
    panel: RecapListView | null;
    controls: string;
    onToggle: (view: RecapListView) => void;
  }

  const { panel, controls, onToggle }: Props = $props();

  const LINKS = [
    { view: "transcript" as const, label: m.calls_recap_transcript_label() },
    { view: "chat" as const, label: m.calls_recap_chat_label() },
  ];
</script>

<p class="flex items-center gap-1.5 text-[13px] font-medium">
  {#each LINKS as { view, label }, index (view)}
    {#if index > 0}
      <span aria-hidden="true" class="text-muted-foreground/60">·</span>
    {/if}
    <button
      type="button"
      data-recap-panel-link={view}
      aria-expanded={panel === view}
      aria-controls={panel === null ? undefined : controls}
      class={cn(
        "-my-2 rounded-sm py-2 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        panel === view && "text-foreground",
      )}
      onclick={() => onToggle(view)}
    >
      {label}
    </button>
  {/each}
</p>
