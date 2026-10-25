<script module lang="ts">
  import type { Component } from "svelte";
  import type { BuiltInIntegrationId } from "$lib/copy/integrations";
  import MemoryFragment from "$lib/components/after/bento/MemoryFragment.svelte";
  import GithubMoment from "$lib/components/integrations/moments/GithubMoment.svelte";
  import GranolaMoment from "$lib/components/integrations/moments/GranolaMoment.svelte";
  import LinearMoment from "$lib/components/integrations/moments/LinearMoment.svelte";
  import McpMoment from "$lib/components/integrations/moments/McpMoment.svelte";
  import WebhookMoment from "$lib/components/integrations/moments/WebhookMoment.svelte";

  const MOMENTS: Record<BuiltInIntegrationId, { stage: Component; rewinds: boolean }> = {
    github: { stage: GithubMoment, rewinds: true },
    linear: { stage: LinearMoment, rewinds: true },
    granola: { stage: GranolaMoment, rewinds: true },
    mcp: { stage: McpMoment, rewinds: true },
    coding: { stage: MemoryFragment, rewinds: false },
    webhooks: { stage: WebhookMoment, rewinds: true },
  };
</script>

<script lang="ts">
  import BentoCard from "$lib/components/after/bento/BentoCard.svelte";
  import { INTEGRATIONS_COPY } from "$lib/copy/integrations";
  import "$lib/components/after/bento.css";
</script>

<section id="built-in" class="integrations-section" aria-labelledby="integrations-built-in">
  <div class="integrations-section-lead">
    <h2 id="integrations-built-in">{INTEGRATIONS_COPY.builtInHeading}</h2>
    <p>{INTEGRATIONS_COPY.builtInLine}</p>
  </div>
  <div class="integrations-moments" data-layout="built-in">
    {#each INTEGRATIONS_COPY.builtIn as integration (integration.id)}
      {@const moment = MOMENTS[integration.id]}
      <BentoCard
        title={integration.name}
        body={integration.body}
        surface="integrations"
        rewinds={moment.rewinds}
      >
        <moment.stage />
      </BentoCard>
    {/each}
  </div>
</section>
