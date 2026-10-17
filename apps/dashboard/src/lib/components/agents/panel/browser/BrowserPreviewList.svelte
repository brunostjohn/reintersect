<script lang="ts">
  import type { CodingPreviewRow } from "./types.ts";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import {
    PREVIEW_DOT_CLASS,
    previewPresentation,
    previewTone,
  } from "$lib/components/agents/mdx/components/previewStatus";
  import { previewLabel } from "./previewAddress";

  interface Props {
    previews: ReadonlyArray<CodingPreviewRow>;
    onPick: (previewId: string) => void;
  }

  const { previews, onPick }: Props = $props();
</script>

<div class="flex h-full items-center justify-center overflow-y-auto px-4 py-6">
  <ul
    class="flex w-full max-w-md flex-col gap-2"
    aria-label={m.agents_panel_browser_pick_preview()}
  >
    {#each previews as preview (preview.id)}
      <li>
        <button
          type="button"
          class="flex h-11 w-full items-center gap-3 rounded-lg bg-muted/40 px-3 text-sm text-foreground transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background active:bg-muted/70"
          onclick={() => onPick(preview.id)}
        >
          <span
            class={cn(
              "size-1.5 shrink-0 rounded-full",
              PREVIEW_DOT_CLASS[previewTone(previewPresentation({ row: preview, loading: false }))],
            )}
            aria-hidden="true"
          ></span>
          <span class="min-w-0 truncate">{previewLabel(preview)}</span>
          <span class="ml-auto shrink-0 font-mono text-[13px] tabular-nums text-muted-foreground">
            :{preview.port}
          </span>
        </button>
      </li>
    {/each}
  </ul>
</div>
