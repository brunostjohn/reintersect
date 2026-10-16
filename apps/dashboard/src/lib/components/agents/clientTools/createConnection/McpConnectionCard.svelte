<script lang="ts">
  import type { McpConnectLanding } from "$lib/components/apps/mcpConnect";
  import type { McpConnectionCardConnector } from "./types";
  import LoaderCircleIcon from "@lucide/svelte/icons/loader-circle";
  import TriangleAlertIcon from "@lucide/svelte/icons/triangle-alert";
  import { connectionPurposeSentence } from "@reintersect/background-jobs/ai/clientTools";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn } from "@reintersect/ui";
  import { AppLogo } from "$lib/components/apps";
  import { mcpConnectFailureLine } from "$lib/components/apps/mcpConnect";
  import McpServerTile from "$lib/components/ui/settings/parts/organisation/integrations/mcpServers/McpServerTile.svelte";
  import { useAgentNoun } from "$lib/preferences";

  interface Props {
    connector: McpConnectionCardConnector | undefined;
    missing?: boolean;
    purpose: string;
    requiredScope?: string;
    landing?: McpConnectLanding;
    canConnect: boolean;
    connectHref: string;
    cancelled?: boolean;
    onCancel?: () => void;
  }

  const {
    connector,
    missing = false,
    purpose,
    requiredScope,
    landing,
    canConnect,
    connectHref,
    cancelled = false,
    onCancel,
  }: Props = $props();

  const agentNoun = useAgentNoun();

  const connectorName = $derived(connector?.name ?? m.common_labels_an_app());
  const title = $derived(
    requiredScope === undefined
      ? m.agents_create_connection_title({ nounTitle: agentNoun.title, toolkitName: connectorName })
      : m.mcp_connectors_agent_grant_title({ nounTitle: agentNoun.title, connectorName }),
  );
  const subtitle = $derived(connectionPurposeSentence({ toolkitName: connectorName, purpose }));
</script>

<div class="flex flex-col gap-3 p-2">
  <div class="flex items-center gap-3">
    {#if connector?.appId}
      <AppLogo
        appId={connector.appId}
        name={connector.name}
        iconAssetId={connector.iconAssetId}
        size="header"
      />
    {:else}
      <McpServerTile size="header" />
    {/if}
    <div class="flex min-w-0 flex-col gap-0.5">
      <p class="text-sm font-medium text-pretty">{title}</p>
      <p class="text-muted-foreground text-[13px] text-pretty">{subtitle}</p>
      {#if connector?.signIn && !missing}
        <p
          class={cn(
            "mt-0.5 flex items-start gap-1.5 text-xs text-pretty",
            connector.signIn.elsewhere ? "text-warning" : "text-muted-foreground",
          )}
        >
          {#if connector.signIn.elsewhere}
            <span class="flex h-[1lh] shrink-0 items-center">
              <TriangleAlertIcon class="size-3.5" aria-hidden="true" />
            </span>
            {m.mcp_connectors_sign_in_elsewhere({ host: connector.signIn.host })}
          {:else}
            {m.mcp_connectors_sign_in_host({ host: connector.signIn.host })}
          {/if}
        </p>
      {/if}
    </div>
  </div>

  {#if requiredScope !== undefined && !missing}
    <div class="flex flex-col gap-1.5 ps-[3.25rem]">
      <p class="text-muted-foreground text-[13px] text-pretty">
        {m.mcp_connectors_agent_grant_scope({ connectorName })}
      </p>
      <code
        class="bg-muted/50 text-foreground/90 w-fit max-w-full truncate rounded-md px-1.5 py-0.5 font-mono text-xs"
        >{requiredScope}</code
      >
    </div>
  {/if}

  {#if missing}
    <p class="text-muted-foreground text-[13px]" role="status">{m.mcp_connectors_not_found()}</p>
  {:else if landing?.kind === "connected"}
    <p class="text-muted-foreground flex items-center gap-2 text-[13px]" role="status">
      <LoaderCircleIcon class="size-3.5 shrink-0 animate-spin" aria-hidden="true" />
      {m.mcp_connectors_agent_connected_resuming({ connectorName })}
    </p>
  {:else if landing?.kind === "failed"}
    <div class="flex flex-col gap-0.5" role="status">
      <p class="text-[13px] font-medium">
        {m.mcp_connectors_agent_failed_title({ connectorName })}
      </p>
      <p class="text-muted-foreground text-[13px] text-pretty">
        {mcpConnectFailureLine(landing.reason)}
      </p>
    </div>
  {:else if !canConnect}
    <p class="text-muted-foreground text-[13px] text-pretty">
      {m.mcp_connectors_agent_starter_only()}
    </p>
  {/if}

  {#if landing === undefined}
    <div class="flex items-center gap-2">
      {#if canConnect && !missing}
        <Button size="sm" class="rounded-full" href={connectHref}>
          {requiredScope === undefined
            ? m.common_actions_connect()
            : m.mcp_connectors_agent_grant_action()}
        </Button>
      {/if}

      {#if onCancel}
        <Button
          variant="ghost"
          size="sm"
          disabled={cancelled}
          class="rounded-full"
          onclick={onCancel}
        >
          {m.common_actions_cancel()}
        </Button>
      {/if}
    </div>
  {/if}
</div>
