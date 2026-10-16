<script lang="ts">
  import type { ClientToolProps } from "$lib/components/agents/parts/types";
  import { clientToolCancellations } from "@reintersect/background-jobs/ai/clientTools";
  import { queries } from "@reintersect/zero";
  import { Array, Option } from "effect";
  import { onMount, untrack } from "svelte";
  import { replaceState } from "$app/navigation";
  import { page } from "$app/state";
  import {
    mcpConnectHref,
    mcpConnectLandingOf,
    mcpConnectReturnPath,
    withoutMcpConnectParams,
  } from "$lib/components/apps/mcpConnect";
  import { mcpSignInOf } from "$lib/components/ui/settings/parts/organisation/integrations/mcpServers/mcpServerStatus";
  import { useZeroQuery } from "$lib/components/zero";
  import McpConnectionCard from "./McpConnectionCard.svelte";

  interface Props extends ClientToolProps<"createConnection"> {
    connectorId: string;
    requiredScope?: string;
  }

  const { input, skip, chatId, toolCallId, startedByMe, connectorId, requiredScope }: Props =
    $props();

  const connectors = useZeroQuery(() => queries.mcpConnectors.workspace({}));

  const connector = $derived(
    Option.getOrUndefined(
      Array.findFirst(connectors.current ?? [], ({ id }) => id === connectorId),
    ),
  );
  const cardConnector = $derived(
    connector === undefined
      ? undefined
      : {
          name: connector.name,
          appId: connector.app?.id ?? null,
          iconAssetId: connector.app?.iconAssetId ?? null,
          ...Option.match(mcpSignInOf(connector), {
            onNone: () => ({}),
            onSome: (signIn) => ({ signIn }),
          }),
        },
  );
  const missing = $derived(connectors.complete && connector === undefined);
  const landing = untrack(() =>
    Option.getOrUndefined(mcpConnectLandingOf(page.url.searchParams, connectorId)),
  );
  const connectHref = $derived(
    mcpConnectHref({
      connectorId,
      scope: requiredScope,
      turn: { conversationId: chatId, toolCallId },
      returnTo: mcpConnectReturnPath(page.url),
    }),
  );

  let cancelled = $state(false);

  const cancel = () => {
    if (cancelled) return;

    cancelled = true;
    void skip(clientToolCancellations.createConnection(input)).catch(() => undefined);
  };

  onMount(() => {
    if (landing !== undefined) replaceState(withoutMcpConnectParams(page.url), page.state);
  });
</script>

<McpConnectionCard
  connector={cardConnector}
  {missing}
  purpose={input.purpose}
  {requiredScope}
  {landing}
  canConnect={startedByMe}
  {connectHref}
  {cancelled}
  onCancel={cancel}
/>
