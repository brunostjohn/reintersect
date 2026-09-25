<script lang="ts">
  import type { Connection, ConnectionScope } from "@reintersect/backend/schema";
  import type { SuggestedToolkit } from "./suggestedToolkits";
  import CircleCheck from "@lucide/svelte/icons/circle-check";
  import { m } from "@reintersect/copy/messages";
  import { cn, Shimmer } from "@reintersect/ui";
  import { useQueryClient } from "@tanstack/svelte-query";
  import { analytics } from "$lib/analytics";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import {
    CONNECTION_POLL_TIMEOUT_MS,
    ConnectionFlow,
    connectionsQueryKey,
    dropConnection,
    patchConnectionStatus,
    seedConnection,
    ToolkitPresentationIcon,
  } from "$lib/components/connections";

  interface Props {
    toolkit: SuggestedToolkit;
    connectionScope: ConnectionScope;
    connection?: Connection;
  }

  const ROOT_CLASS =
    "flex h-full min-h-[5.5rem] w-full flex-col items-start justify-between gap-3 rounded-xl border border-muted-foreground/20 p-3.5 text-left transition-colors";
  const INTERACTIVE_CLASS =
    "hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

  const { toolkit, connectionScope, connection }: Props = $props();

  const auth = useAuthContext();
  const queryClient = useQueryClient();

  let seededAccountId = $state<string | null>(null);
  let failure = $state<string | null>(null);

  const listKey = $derived(connectionsQueryKey(auth.memberId));
  const connected = $derived(connection?.status === "ACTIVE");

  const flow = new ConnectionFlow({
    timeoutMs: CONNECTION_POLL_TIMEOUT_MS,
    onSettled: (outcome) => {
      const seeded = seededAccountId;
      seededAccountId = null;

      if (outcome.kind === "connected") {
        patchConnectionStatus(queryClient, listKey, outcome.connectedAccountId, "ACTIVE");
        failure = null;
        analytics.capture("onboarding_tool_connected", {
          tool: toolkit.slug,
          kind: "connector",
          scope: connectionScope,
        });

        return;
      }

      if (seeded !== null) dropConnection(queryClient, listKey, seeded);

      failure =
        outcome.kind === "failed"
          ? m.onboarding_tools_connect_failed({ toolkitName: toolkit.name })
          : m.onboarding_tools_connect_timed_out({ toolkitName: toolkit.name });

      analytics.capture("onboarding_tool_connect_failed", {
        tool: toolkit.slug,
        kind: "connector",
        scope: connectionScope,
        reason: outcome.kind === "failed" ? "failed" : "timeout",
      });
    },
  });

  const waiting = $derived(flow.isStarting || flow.isWaiting);
  const failureLine = $derived(connected || waiting ? null : failure);
  const interactive = $derived(!(connected || waiting));

  const connect = async () => {
    failure = null;

    analytics.capture("onboarding_tool_connect_clicked", {
      tool: toolkit.slug,
      kind: "connector",
      scope: connectionScope,
    });

    const start = await flow.begin(toolkit.slug, connectionScope);

    if (!start.ok) {
      seededAccountId = null;
      failure =
        start.reason ?? m.onboarding_tools_connect_start_failed({ toolkitName: toolkit.name });

      analytics.capture("onboarding_tool_connect_failed", {
        tool: toolkit.slug,
        kind: "connector",
        scope: connectionScope,
        reason: "begin",
      });

      return;
    }

    if ("handedOffToProvider" in start) return;

    seededAccountId = start.connectedAccountId;

    seedConnection(queryClient, listKey, {
      connectedAccountId: start.connectedAccountId,
      toolkitSlug: toolkit.slug,
      toolkitName: toolkit.name,
      status: "INITIATED",
      scope: connectionScope,
    });
  };
</script>

{#snippet tile()}
  <span class="flex w-full items-center gap-2.5">
    <ToolkitPresentationIcon slug={toolkit.slug} name={toolkit.name} />
    <span class="text-sm font-medium leading-snug">{toolkit.name}</span>
  </span>

  {#if connected}
    <span class="flex items-center gap-1.5 text-[13px] text-muted-foreground">
      <CircleCheck class="size-3.5 shrink-0" />
      {m.common_status_connected()}
    </span>
  {:else if waiting}
    <span class="flex flex-col items-start gap-1">
      <Shimmer as="span" class="text-[13px] text-muted-foreground">
        {m.onboarding_tools_waiting_for({ name: toolkit.name })}
      </Shimmer>
      <button
        type="button"
        class="text-[13px] text-muted-foreground underline underline-offset-2 transition-colors hover:text-foreground"
        onclick={() => void connect()}
      >
        {m.common_actions_try_again()}
      </button>
    </span>
  {:else if failureLine !== null}
    <span class="line-clamp-2 text-[13px] text-muted-foreground" role="alert">{failureLine}</span>
  {:else}
    <span class="text-[13px] text-muted-foreground">{m.common_actions_connect()}</span>
  {/if}
{/snippet}

{#if interactive}
  <button
    type="button"
    class={cn(ROOT_CLASS, INTERACTIVE_CLASS)}
    aria-label={m.onboarding_tools_connect_named({ toolkitName: toolkit.name })}
    onclick={() => void connect()}
  >
    {@render tile()}
  </button>
{:else}
  <div class={ROOT_CLASS}>
    {@render tile()}
  </div>
{/if}
