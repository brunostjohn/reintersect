<script lang="ts">
  import type { ReferenceBlockBodyProps } from "#svelte/nodes/externalReference/providers/types.ts";
  import type { IntegrationGrantedDetails } from "./types";
  import { m } from "@reintersect/copy/messages";
  import {
    grantedDetailsOf,
    integrationDetailsOf,
    integrationKindLabel,
    integrationUpdatedAt,
  } from "@reintersect/tiptap/isomorphic/blockUiView";
  import { useTimestamp } from "@reintersect/ui/useTimestamp";
  import BlockAttribution from "#svelte/nodes/blockUi/frame/block/BlockAttribution.svelte";
  import { provideBlockUiFrame } from "#svelte/nodes/blockUi/frame/host.ts";
  import { useIntegrationApp } from "./appAdapter";
  import IntegrationReferenceTree from "./IntegrationReferenceTree.svelte";
  import IntegrationWithheldNotice from "./IntegrationWithheldNotice.svelte";

  const { details }: ReferenceBlockBodyProps = $props();

  const integration = $derived(integrationDetailsOf(details));
  const app = useIntegrationApp(() => integration?.appId);
  const attributed = $derived(app.current?.system !== true);

  provideBlockUiFrame(() => ({ attribution: app.current, bare: true }));

  const updatedAt = $derived(integrationUpdatedAt(grantedDetailsOf(details)?.updatedAt));
  const timestamp = useTimestamp(() => ({ time: updatedAt ?? new Date(0), live: false }));
</script>

{#snippet card(core: IntegrationGrantedDetails)}
  {@const subtitle = core.subtitle?.trim()}
  {@const summary = core.summary.trim()}
  {#if subtitle || summary}
    <div class="flex min-w-0 flex-col gap-1.5" data-integration-body="card">
      {#if subtitle}
        <p class="truncate text-[13px] leading-[1.4] text-muted-foreground">{subtitle}</p>
      {/if}
      {#if summary}
        <p class="line-clamp-3 break-words text-[13px] leading-[1.5] text-foreground/80">
          {summary}
        </p>
      {/if}
    </div>
  {/if}
{/snippet}

{#if integration}
  <div class="flex min-w-0 flex-col gap-3" data-integration-access={integration.access}>
    {#if integration.access === "granted"}
      {@const core = integration}
      {#if core.block}
        <div class="relative min-w-0" data-integration-body="tree">
          <IntegrationReferenceTree block={core.block} details={core}>
            {#snippet fallback()}
              {@render card(core)}
            {/snippet}
          </IntegrationReferenceTree>
        </div>
      {:else}
        {@render card(core)}
      {/if}
    {:else}
      <IntegrationWithheldNotice
        access={integration.access}
        noun={integrationKindLabel(integration.identifier)}
        appName={app.current?.name}
      />
    {/if}

    {#if attributed || updatedAt}
      <div
        class="relative flex min-w-0 items-center gap-1.5 text-[12.5px] leading-5 text-muted-foreground"
        data-integration-attribution
      >
        {#if attributed}
          <BlockAttribution />
        {/if}
        {#if updatedAt}
          {#if attributed}
            <span aria-hidden="true">·</span>
          {/if}
          <span class="shrink-0 whitespace-nowrap tabular-nums"
            >{m.common_status_updated_at({ time: timestamp.time })}</span
          >
        {/if}
      </div>
    {/if}
  </div>
{/if}
