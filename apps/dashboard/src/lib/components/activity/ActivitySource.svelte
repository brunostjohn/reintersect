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
    children?: Snippet;
  }

  const { state, note, children }: Props = $props();

  const headingId = $props.id();
</script>

<section aria-labelledby={headingId} class="flex flex-col gap-2" data-cta-source={state}>
  <h3 id={headingId} class="text-xs font-semibold uppercase leading-6 text-muted-foreground">
    {m.activity_source_heading()}
  </h3>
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
