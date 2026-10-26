<script module lang="ts">
  export type ActivitySourceState = "loading" | "ready" | "empty" | "unavailable";
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import Inbox from "@lucide/svelte/icons/inbox";
  import Trash2 from "@lucide/svelte/icons/trash-2";
  import { m } from "@reintersect/copy/messages";
  import { Skeleton } from "@reintersect/ui";
  import ActivityPaneState from "./ActivityPaneState.svelte";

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
    <ActivityPaneState
      icon={state === "unavailable" ? Trash2 : Inbox}
      title={note ?? ""}
      size="section"
      class="border border-dashed border-border/70"
      data-cta-source-note=""
    />
  {/if}
</section>
