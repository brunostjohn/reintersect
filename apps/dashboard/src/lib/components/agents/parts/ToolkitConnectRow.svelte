<script lang="ts">
  import type { ConnectionScope } from "@reintersect/backend/schema";
  import type { ToolkitTarget } from "./types";
  import CircleCheckIcon from "@lucide/svelte/icons/circle-check";
  import LoaderCircleIcon from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { useQueryClient } from "@tanstack/svelte-query";
  import { page } from "$app/state";
  import { mcpConnectHref, mcpConnectReturnPath } from "$lib/components/apps/mcpConnect";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import {
    CONNECTION_POLL_TIMEOUT_MS,
    ConnectionFlow,
    connectionsQueryKey,
    internalToolkitSlug,
    seedConnection,
  } from "$lib/components/connections";
  import { useOrgPermissions } from "$lib/hooks";
  import ToolkitMark from "./ToolkitMark.svelte";

  interface Props {
    target: ToolkitTarget;
    connected: boolean;
  }

  const ACTION_CLASS = "h-7 shrink-0 rounded-full px-3 text-xs";

  const { target, connected }: Props = $props();

  const auth = useAuthContext();
  const queryClient = useQueryClient();
  const orgPermissions = useOrgPermissions();

  let connectedHere = $state(false);
  let failure = $state<string | null>(null);

  const suggestion = $derived(target.kind === "suggestion");
  const scope = $derived<ConnectionScope>(target.authType === "workspace" ? "workspace" : "member");
  const canAct = $derived(scope === "member" || orgPermissions.hasRole(["admin", "owner"]));
  const done = $derived(suggestion ? connected || connectedHere : connectedHere);
  const actionLabel = $derived(
    suggestion ? m.common_actions_connect() : m.common_actions_reconnect(),
  );
  const line = $derived.by(() => {
    if (done) return target.name;

    return suggestion
      ? m.agents_activity_tool_search_not_connected({ name: target.name })
      : m.common_feedback_provider_needs_reconnecting({ provider: target.name });
  });
  const mcpHref = $derived(
    target.connector === undefined
      ? undefined
      : mcpConnectHref({
          connectorId: target.connector.connectorId,
          returnTo: mcpConnectReturnPath(page.url),
        }),
  );

  const failureLine = () =>
    suggestion
      ? m.agents_activity_tool_search_connect_failed({ name: target.name })
      : m.agents_activity_tool_search_reconnect_failed({ name: target.name });

  const flow = new ConnectionFlow({
    timeoutMs: CONNECTION_POLL_TIMEOUT_MS,
    onSettled: (outcome) => {
      if (outcome.kind !== "connected") {
        failure = failureLine();

        return;
      }

      seedConnection(queryClient, connectionsQueryKey(auth.memberId), {
        connectedAccountId: outcome.connectedAccountId,
        toolkitSlug: internalToolkitSlug(target.toolkit),
        toolkitName: target.name,
        status: "ACTIVE",
        scope: outcome.scope,
      });
      connectedHere = true;
      failure = null;
    },
  });

  const busy = $derived(flow.isStarting || flow.isWaiting);

  const connect = async () => {
    if (busy) return;

    failure = null;

    const start = await flow.begin(internalToolkitSlug(target.toolkit), scope);

    if (!start.ok) failure = start.reason ?? failureLine();
  };
</script>

<li class="flex flex-col gap-1 px-3 py-2" data-toolkit-connect-row={target.kind}>
  <div class="flex min-h-7 items-center gap-2.5">
    <ToolkitMark toolkit={target.toolkit} name={target.name} connector={target.connector} />
    <p class="text-foreground/90 min-w-0 flex-1 truncate leading-5">{line}</p>
    {#if done}
      <span class="text-muted-foreground flex shrink-0 items-center gap-1.5 leading-5">
        <CircleCheckIcon class="text-success size-3.5" aria-hidden="true" />
        {m.common_status_connected()}
      </span>
    {:else if mcpHref}
      <Button variant="outline" size="sm" class={ACTION_CLASS} href={mcpHref}>{actionLabel}</Button>
    {:else if canAct}
      <Button
        variant="outline"
        size="sm"
        class={ACTION_CLASS}
        disabled={busy}
        aria-busy={busy || undefined}
        onclick={() => void connect()}
      >
        {#if busy}
          <LoaderCircleIcon class="size-3.5 animate-spin" aria-hidden="true" />
          {m.common_status_connecting()}
        {:else}
          {actionLabel}
        {/if}
      </Button>
    {/if}
  </div>

  {#if !(done || canAct || mcpHref)}
    <p class="text-muted-foreground ps-6.5 leading-5 text-pretty">
      {m.agents_activity_tool_search_admin_reconnect({ name: target.name })}
    </p>
  {/if}

  {#if failure && !done}
    <p class="text-destructive ps-6.5 leading-5 text-pretty" role="alert">{failure}</p>
  {/if}

  {#if flow.redirectUrl && !done}
    <a
      class="text-foreground hover:text-foreground/80 ps-6.5 leading-5 underline underline-offset-2"
      href={flow.redirectUrl}
      target="_blank"
      rel="noopener noreferrer"
    >
      {m.common_feedback_didnt_open_continue_in_new_tab()}
    </a>
  {/if}
</li>
