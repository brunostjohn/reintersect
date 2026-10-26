<script lang="ts">
  import type { ActivityEntry, HeaderSlots } from "./types";
  import Unplug from "@lucide/svelte/icons/unplug";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import {
    providerHref,
    workspaceIntegrationFor,
  } from "$lib/components/ui/settings/parts/organisation/integrations/definitions";
  import { useGranolaConnect } from "$lib/components/ui/settings/parts/organisation/integrations/useGranolaConnect.svelte";
  import { useWorkspaceIntegrationConnect } from "$lib/components/ui/settings/parts/organisation/integrations/useWorkspaceIntegrationConnect.svelte";
  import {
    integrationHeaderFacts,
    isIntegrationLive,
  } from "$lib/components/ui/settings/parts/organisation/integrations/workspaceIntegrationStatus";
  import { useZeroQuery } from "$lib/components/zero";
  import ActivityCtaFact from "./ActivityCtaFact.svelte";
  import ActivityCtaHost from "./ActivityCtaHost.svelte";
  import { untitledLabel } from "./activityReasons";

  interface Props {
    entry: ActivityEntry;
    slots: HeaderSlots;
  }

  const { entry, slots }: Props = $props();

  const connect = useWorkspaceIntegrationConnect(useGranolaConnect());
  const integrationsQuery = useZeroQuery(() => queries.integrations.workspaceIntegrations({}));

  const row = $derived(integrationsQuery.current?.find(({ id }) => id === entry.subjectId));
  const definition = $derived(row ? workspaceIntegrationFor(row.provider) : undefined);
  const live = $derived(row !== undefined && isIntegrationLive(row));
  const status = $derived.by(() => {
    if (row) return "ready";
    if (integrationsQuery.error !== undefined) return "failed";

    return integrationsQuery.complete ? "missing" : "loading";
  });
</script>

<ActivityCtaHost
  kind="integration"
  title={definition?.title ?? entry.title ?? untitledLabel(entry.subjectKind)}
  {slots}
  {status}
  missing={m.activity_integration_missing()}
  context={live ? null : m.activity_integration_context()}
  handled={live ? m.activity_integration_reconnected() : null}
  onretry={integrationsQuery.refetch}
>
  {#snippet facts()}
    {#if row && definition}
      <ActivityCtaFact class={live ? undefined : "text-foreground"}>
        {#snippet lead()}
          <Unplug class="size-3.5" aria-hidden="true" />
        {/snippet}
        {integrationHeaderFacts({ description: definition.description, row })}
      </ActivityCtaFact>
    {/if}
  {/snippet}

  {#snippet actions()}
    {#if row && definition}
      {#if definition.auth === "oauth"}
        <Button
          size="sm"
          class="h-8 px-3 text-[13px]"
          disabled={connect.isConnecting(row.provider)}
          onclick={() => connect.start(definition)}
        >
          {m.activity_integration_reconnect()}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          class="h-8 px-3 text-[13px]"
          href={providerHref(row.provider)}
        >
          {m.activity_integration_settings()}
        </Button>
      {:else}
        <Button size="sm" class="h-8 px-3 text-[13px]" href={providerHref(row.provider)}>
          {m.activity_integration_reconnect()}
        </Button>
      {/if}
    {/if}
  {/snippet}
</ActivityCtaHost>
