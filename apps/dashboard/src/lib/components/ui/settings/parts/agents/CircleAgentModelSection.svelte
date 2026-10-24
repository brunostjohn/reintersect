<script lang="ts">
  import type { Snippet } from "svelte";
  import { m } from "@reintersect/copy/messages";

  interface Props {
    description: string;
    note?: string;
    children: Snippet<[string]>;
  }

  const { description, note, children }: Props = $props();

  const headingId = $props.id();
</script>

<section class="mt-8 space-y-2.5" aria-labelledby={headingId}>
  <div class="space-y-0.5">
    <h2 id={headingId} class="text-sm font-medium text-muted-foreground">
      {m.settings_agents_circle_agent_model_heading()}
    </h2>
    <p class="text-[13px] text-muted-foreground">{description}</p>
    {#if note}
      <p class="text-[13px] text-muted-foreground" data-testid="circle-agent-model-note">{note}</p>
    {/if}
  </div>

  {@render children(headingId)}
</section>
