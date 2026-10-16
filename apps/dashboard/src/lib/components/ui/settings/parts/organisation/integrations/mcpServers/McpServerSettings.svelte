<script lang="ts">
  import type { WorkspaceMcpConnector } from "./types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { Button, Switch } from "@reintersect/ui";
  import { createMutation } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { toast } from "svelte-sonner";
  import { IntegrationSection } from "$lib/components/ui/settings/parts/integrations";
  import { eq, McpConnectorsRPCClient } from "$lib/effect";
  import { useAgentNoun } from "$lib/preferences";
  import RemoveMcpServerDialog from "./RemoveMcpServerDialog.svelte";

  const ENABLED_ID = "mcp-server-enabled";
  const ROW_CLASS = "flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3";

  interface PendingEnabled {
    readonly enabled: boolean;
    readonly since: number;
  }

  interface Props {
    connector: WorkspaceMcpConnector;
    removing: boolean;
    onremove: () => void;
  }

  const { connector, removing, onremove }: Props = $props();

  const agentNoun = useAgentNoun();

  let pendingEnabled = $state<PendingEnabled | null>(null);
  let removeOpen = $state(false);

  const enabled = $derived(
    pendingEnabled !== null && pendingEnabled.since === connector.updatedAt
      ? pendingEnabled.enabled
      : connector.status !== "Disabled",
  );
  const managedBy = $derived(connector.app?.name ?? null);

  const setEnabled = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* (next: boolean) {
        const client = yield* McpConnectorsRPCClient;

        return yield* client.SetMcpConnectorEnabled({ connectorId: connector.id, enabled: next });
      }),
      onError: (_error: unknown, next: boolean) => {
        pendingEnabled = null;
        toast.error(
          next
            ? m.mcp_connectors_enable_failed({ name: connector.name })
            : m.mcp_connectors_disable_failed({ name: connector.name }),
        );
      },
    }),
  );

  const toggle = (next: boolean) => {
    pendingEnabled = { enabled: next, since: connector.updatedAt };
    setEnabled.mutate(next);
  };
</script>

<IntegrationSection title={m.mcp_connectors_settings_title()}>
  <div class="divide-y divide-muted-foreground/20">
    <div class={ROW_CLASS}>
      <label for={ENABLED_ID} class="min-w-0 flex-1 basis-56 cursor-pointer select-none">
        <span class="block text-[13px] font-medium leading-tight">
          {m.mcp_connectors_enabled_label({ nounLowerPlural: agentNoun.lowerPlural })}
        </span>
        <span class="mt-px block text-pretty text-[13px] leading-snug text-muted-foreground">
          {m.mcp_connectors_enabled_description({ nounLower: agentNoun.lower })}
        </span>
      </label>
      <Switch id={ENABLED_ID} class="shrink-0" checked={enabled} onCheckedChange={toggle} />
    </div>
    <div class={ROW_CLASS}>
      <p class="min-w-0 flex-1">
        <span class="block text-[13px] font-medium leading-tight">
          {m.mcp_connectors_address_label()}
        </span>
        <span class="mt-0.5 block break-all font-mono text-xs text-muted-foreground">
          {connector.url}
        </span>
      </p>
    </div>
    {#if managedBy !== null}
      <p class="px-4 py-3 text-[13px] leading-snug text-muted-foreground">
        {m.mcp_connectors_managed_by({ appName: managedBy })}
      </p>
    {/if}
  </div>
</IntegrationSection>

{#if managedBy === null}
  <RemoveMcpServerDialog
    bind:open={removeOpen}
    name={connector.name}
    onConfirm={() => {
      removeOpen = false;
      onremove();
    }}
  />

  <IntegrationSection title={m.mcp_connectors_remove_section_title()}>
    <div class={ROW_CLASS}>
      <p class="min-w-0 flex-1 basis-56 text-[13px] leading-snug text-muted-foreground">
        {m.mcp_connectors_remove_section_description({ nounTitlePlural: agentNoun.titlePlural })}
      </p>
      <Button
        variant="outline"
        size="sm"
        class="ml-auto h-8 shrink-0 rounded-full px-3 text-[13px] text-destructive hover:text-destructive"
        disabled={removing}
        onclick={() => (removeOpen = true)}
      >
        {#if removing}
          <LoaderCircle class="size-3.5 animate-spin" aria-hidden="true" />
        {/if}
        {m.mcp_connectors_remove_action({ name: connector.name })}
      </Button>
    </div>
  </IntegrationSection>
{/if}
