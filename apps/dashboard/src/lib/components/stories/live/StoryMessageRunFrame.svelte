<script module lang="ts">
  export const STORY_RUN_MESSAGE_PX = 54;
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn } from "@reintersect/ui";
  import { prefersReducedMotion } from "svelte/motion";
  import { fade } from "svelte/transition";
  import { useStoryDocumentReady } from "$lib/components/stories/document/storyDocumentReadiness.svelte";

  interface Props {
    place: string;
    href: string | undefined;
    count: number;
    settled: boolean;
    failed: boolean;
    onretry: () => void;
    glyph: Snippet;
    children: Snippet;
  }

  const { place, href, count, settled, failed, onretry, glyph, children }: Props = $props();

  const readiness = useStoryDocumentReady({
    key: "message-run",
    ready: () => settled || failed,
  });

  const reservedPx = $derived(readiness.reserve ? count * STORY_RUN_MESSAGE_PX : 0);
  const reveal = $derived({ duration: prefersReducedMotion.current ? 0 : 150 });
</script>

<section
  class="flex min-w-0 flex-col overflow-hidden rounded-xl border border-border/70 text-foreground"
  aria-label={m.stories_document_message_run_label({ place })}
  aria-busy={!(settled || failed)}
  data-story-message-run-frame=""
>
  {#if !failed}
    <header
      class="flex h-9 min-w-0 items-center gap-1.5 border-b border-border/70 bg-muted/30 px-4 text-[13px] leading-5 text-muted-foreground"
    >
      {#if settled}
        <span
          class="flex size-4 shrink-0 items-center justify-center"
          aria-hidden="true"
          in:fade={reveal}
        >
          {@render glyph()}
        </span>
        <span class="min-w-0 flex-1 truncate" in:fade={reveal}>{place}</span>
        {#if href}
          <a
            in:fade={reveal}
            {href}
            class={cn(
              "-me-1.5 flex h-6 shrink-0 items-center rounded-md px-1.5 transition-colors motion-reduce:transition-none",
              "hover:text-foreground focus-visible:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            )}
          >
            {m.stories_document_message_run_open()}
          </a>
        {/if}
      {/if}
    </header>
  {/if}

  <div class="px-4 pb-4 pt-2">
    <div class="flex min-w-0 flex-col" style:min-height="{reservedPx}px">
      {#if failed}
        <div class="flex min-h-7 items-center gap-2 pt-2" role="alert">
          <p class="m-0 min-w-0 flex-1 text-[13px] leading-5 text-muted-foreground">
            {m.stories_document_message_run_failed()}
          </p>
          <Button variant="ghost" size="sm" class="h-7 px-2 text-[13px]" onclick={onretry}>
            {m.common_actions_try_again()}
          </Button>
        </div>
      {:else if settled}
        <div class="flex min-w-0 flex-col" in:fade={reveal}>
          {@render children()}
        </div>
      {/if}
    </div>
  </div>
</section>
