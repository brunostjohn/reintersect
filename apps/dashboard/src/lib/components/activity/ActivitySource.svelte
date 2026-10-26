<script module lang="ts">
  export type ActivitySourceState = "loading" | "ready" | "empty" | "unavailable";
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import { m } from "@reintersect/copy/messages";
  import { Skeleton } from "@reintersect/ui";

  interface Props {
    state: ActivitySourceState;
    note?: string;
    href?: string | null;
    hrefLabel?: string;
    children?: Snippet;
  }

  const { state, note, href = null, hrefLabel, children }: Props = $props();

  const headingId = $props.id();
</script>

<section aria-labelledby={headingId} class="flex flex-col gap-2" data-cta-source={state}>
  <div class="flex h-6 items-center gap-2">
    <h3 id={headingId} class="min-w-0 flex-1 text-xs font-semibold uppercase text-muted-foreground">
      {m.activity_source_heading()}
    </h3>
    {#if href && hrefLabel}
      <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
      <a
        {href}
        class="shrink-0 rounded-sm text-[13px] text-muted-foreground underline-offset-2 transition-colors hover:text-foreground hover:underline focus-visible:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        data-cta-source-open=""
      >
        {hrefLabel}
      </a>
    {/if}
  </div>
  {#if state === "ready"}
    {@render children?.()}
  {:else if state === "loading"}
    <div class="flex flex-col gap-2" aria-hidden="true">
      <Skeleton class="h-3.5 w-3/4" />
      <Skeleton class="h-3.5 w-1/2" />
    </div>
  {:else}
    <p class="text-[13px] leading-5 text-muted-foreground" role="status" data-cta-source-note="">
      {note}
    </p>
  {/if}
</section>
