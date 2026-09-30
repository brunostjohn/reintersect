<script lang="ts">
  import type { Snippet } from "svelte";
  import type { RecapGlyph } from "./types";
  import { RECAP_TOPIC_HEADING } from "./recapRow";

  interface Props {
    title: string;
    icon: RecapGlyph;
    count: number;
    children: Snippet;
  }

  const { title, icon: Icon, count, children }: Props = $props();

  const headingId = $props.id();
</script>

{#if count > 0}
  <section class="flex flex-col gap-2" aria-labelledby={headingId}>
    <h3 id={headingId} class="{RECAP_TOPIC_HEADING} flex items-start gap-1.5">
      <span class="flex h-[1lh] w-4 shrink-0 items-center" aria-hidden="true">
        <Icon class="size-4 text-muted-foreground" />
      </span>
      <span class="min-w-0">{title}</span>
    </h3>
    {@render children()}
  </section>
{/if}
