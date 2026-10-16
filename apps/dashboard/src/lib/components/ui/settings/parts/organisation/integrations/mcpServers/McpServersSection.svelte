<script lang="ts">
  import type { AddMcpServerPayload, AddMcpServerProblem, AddMcpServerResult } from "./types";
  import Plus from "@lucide/svelte/icons/plus";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { createMutation } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { ConnectionsSkeleton } from "$lib/components/ui/settings/parts/connections";
  import {
    IntegrationDirectoryRow,
    IntegrationSection,
  } from "$lib/components/ui/settings/parts/integrations";
  import {
    gotoWithinSettings,
    navigateWithinSettings,
  } from "$lib/components/ui/settings/settingsNavigation";
  import { useZeroQuery } from "$lib/components/zero";
  import { eq, McpConnectorsRPCClient } from "$lib/effect";
  import { useAgentNoun } from "$lib/preferences";
  import AddMcpServerForm from "./AddMcpServerForm.svelte";
  import McpServerTile from "./McpServerTile.svelte";
  import { addMcpServerProblemOf } from "./mcpServerFailures";
  import { mcpServerHref, mcpServerRowDetail, mcpServerTone } from "./mcpServerStatus";

  const MESSAGE_CLASS = "px-4 py-3 text-[13px] leading-snug text-muted-foreground";

  interface Props {
    adding?: boolean;
  }

  let { adding = $bindable(false) }: Props = $props();

  const agentNoun = useAgentNoun();
  const connectorsQuery = useZeroQuery(() => queries.mcpConnectors.workspace({}));

  const connectors = $derived(connectorsQuery.current ?? []);

  let problem = $state<AddMcpServerProblem | null>(null);

  const addServer = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* (payload: AddMcpServerPayload) {
        const client = yield* McpConnectorsRPCClient;

        return yield* client.AddMcpConnector(payload);
      }),
      onSuccess: (summary: AddMcpServerResult) => {
        problem = null;
        adding = false;
        gotoWithinSettings(mcpServerHref(summary.id));
      },
      onError: (error) => {
        problem = addMcpServerProblemOf(error);
      },
    }),
  );

  const closeForm = () => {
    adding = false;
    problem = null;
  };
</script>

{#snippet addAction()}
  {#if !adding}
    <Button
      variant="outline"
      size="sm"
      class="h-8 gap-1.5 rounded-full px-3 text-[13px]"
      onclick={() => (adding = true)}
    >
      <Plus class="size-3.5" aria-hidden="true" />
      {m.mcp_connectors_add_action()}
    </Button>
  {/if}
{/snippet}

<IntegrationSection
  title={m.mcp_connectors_section_title()}
  description={m.mcp_connectors_section_description({ nounLowerPlural: agentNoun.lowerPlural })}
  aside={addAction}
>
  {#if adding}
    <AddMcpServerForm
      pending={addServer.isPending}
      {problem}
      onsubmit={(payload) => addServer.mutate(payload)}
      oncancel={closeForm}
      onopen={(connectorId) => gotoWithinSettings(mcpServerHref(connectorId))}
    />
  {/if}

  {#if connectorsQuery.error !== undefined && connectors.length === 0}
    <div class={MESSAGE_CLASS} role="status">
      <p>{m.mcp_connectors_load_failed()}</p>
      <Button
        variant="ghost"
        size="sm"
        class="-ml-2 mt-1.5 h-8 px-2 text-[13px] text-muted-foreground"
        onclick={() => connectorsQuery.refetch()}
      >
        {m.common_actions_try_again()}
      </Button>
    </div>
  {:else if connectorsQuery.loading}
    <ConnectionsSkeleton rows={1} />
  {:else if connectors.length === 0}
    {#if !adding}
      <p class={MESSAGE_CLASS}>
        {m.mcp_connectors_empty({ nounLowerPlural: agentNoun.lowerPlural })}
      </p>
    {/if}
  {:else}
    <div class="divide-y divide-muted-foreground/20">
      {#each connectors as connector (connector.id)}
        {@const href = mcpServerHref(connector.id)}
        <IntegrationDirectoryRow
          {href}
          onclick={(event) => navigateWithinSettings(event, href)}
          title={connector.name}
          detail={mcpServerRowDetail(connector)}
          tone={mcpServerTone(connector)}
        >
          {#snippet leading()}
            <McpServerTile />
          {/snippet}
        </IntegrationDirectoryRow>
      {/each}
    </div>
  {/if}
</IntegrationSection>
