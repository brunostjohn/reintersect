<script module lang="ts">
  export type ActivitySourceState = "loading" | "ready" | "empty" | "unavailable";
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import { m } from "@reintersect/copy/messages";
  import { Button, Skeleton } from "@reintersect/ui";

  interface Props {
    label: string;
    state: ActivitySourceState;
    note?: string;
    onretry?: () => void;
    children?: Snippet;
  }

  const { label, state, note, onretry, children }: Props = $props();

  const headingId = $props.id();
</script>

{#if state !== "empty"}
  <section aria-labelledby={headingId} class="flex flex-col gap-3" data-cta-source={state}>
    <h3 id={headingId} class="text-sm font-medium leading-5 text-muted-foreground">
      {label}
    </h3>
    {#if state === "ready"}
      {@render children?.()}
    {:else if state === "loading"}
      <div class="flex flex-col gap-3" aria-hidden="true">
        {#each [0, 1] as row (row)}
          <div class="flex gap-3">
            <Skeleton class="size-8 shrink-0 rounded-full" />
            <div class="flex flex-1 flex-col gap-1.5 pt-1">
              <Skeleton class="h-3 w-28" />
              <Skeleton class="h-3 w-3/4" />
            </div>
          </div>
        {/each}
      </div>
    {:else}
      <p class="text-sm leading-6 text-muted-foreground" role="status" data-cta-source-note="">
        {note}
      </p>
      {#if onretry}
        <Button
          variant="outline"
          size="sm"
          class="relative h-8 self-start px-3 text-[13px] after:absolute after:-inset-1.5 after:content-['']"
          onclick={onretry}
          data-cta-source-retry=""
        >
          {m.common_actions_try_again()}
        </Button>
      {/if}
    {/if}
  </section>
{/if}
