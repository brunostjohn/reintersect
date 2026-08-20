<script lang="ts">
  import type { ClientToolProps } from "$lib/components/agents/parts/types";
  import ExternalLinkIcon from "@lucide/svelte/icons/external-link";
  import LoaderCircleIcon from "@lucide/svelte/icons/loader-circle";
  import { clientToolCancellations } from "@reintersect/background-jobs/ai/clientTools";
  import { Button } from "@reintersect/ui";
  import { createMutation, createQuery, useQueryClient } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { untrack } from "svelte";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import {
    ConnectionFlow,
    connectionStatusDisplay,
    connectionsQueryKey,
    seedConnection,
    ToolkitLogo,
    toolkitQueryKey,
  } from "$lib/components/connections";
  import { ConnectionsRPCClient, eq } from "$lib/effect";
  import { useAgentNoun } from "$lib/preferences";

  type CreateConnectionOutput = Parameters<ClientToolProps<"createConnection">["submit"]>[0];

  const {
    input,
    submit,
    skip,
    chatId,
    messageId,
    toolCallId,
  }: ClientToolProps<"createConnection"> = $props();

  const ctx = useAuthContext();
  const queryClient = useQueryClient();
  const agentNoun = useAgentNoun();

  const { toolkitSlug, purpose } = $derived(input);

  let resolved = $state(false);
  let watchId = $state<string | null>(null);
  let flowError = $state<string | null>(null);

  const toolkitQuery = createQuery(() =>
    eq.queryOptions({
      queryKey: toolkitQueryKey(toolkitSlug),
      staleTime: Number.POSITIVE_INFINITY,
      queryFn: Effect.fnUntraced(function* () {
        const client = yield* ConnectionsRPCClient;

        return yield* client.GetToolkit({ slug: toolkitSlug });
      }),
    }),
  );

  const connectionsQuery = createQuery(() =>
    eq.queryOptions({
      queryKey: connectionsQueryKey(ctx.memberId),
      queryFn: Effect.fnUntraced(function* () {
        const client = yield* ConnectionsRPCClient;

        return yield* client.ListConnections();
      }),
    }),
  );

  const watchMutation = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* (connectedAccountId: string) {
        const client = yield* ConnectionsRPCClient;

        return yield* client.WatchConnection({
          chatId,
          messageId,
          toolCallId,
          connectedAccountId,
          toolkitSlug,
        });
      }),
    }),
  );

  const stopMutation = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* (id: string) {
        const client = yield* ConnectionsRPCClient;

        return yield* client.StopConnectionWatch({ watchId: id });
      }),
    }),
  );

  const toolkitName = $derived(toolkitQuery.data?.name ?? toolkitSlug);
  const subtitle = $derived.by(() => {
    const clause = purpose.trim().replace(/[.\s]+$/, "");

    if (clause === "") return `To use your ${toolkitName} account.`;

    return `To ${clause.charAt(0).toLowerCase()}${clause.slice(1)}.`;
  });
  const activeConnection = $derived(
    connectionsQuery.data?.find(
      (connection) => connection.toolkitSlug === toolkitSlug && connection.status === "ACTIVE",
    ),
  );

  const stopWatch = (id: string) => {
    void stopMutation.mutateAsync(id).catch(() => undefined);
  };

  const abandonWatch = () => {
    const id = watchId;
    watchId = null;

    if (id !== null) stopWatch(id);
  };

  const finish = async (output: CreateConnectionOutput) => {
    if (resolved) return;

    resolved = true;
    flow.reset();
    abandonWatch();

    const record = output.outcome === "cancelled" ? skip : submit;

    await record(output).catch(() => undefined);
  };

  const flow = new ConnectionFlow({
    onSettled: (outcome) => {
      if (outcome.kind === "connected") {
        seedConnection(queryClient, connectionsQueryKey(ctx.memberId), {
          connectedAccountId: outcome.connectedAccountId,
          toolkitSlug,
          toolkitName,
          status: "ACTIVE",
        });
        void finish({ toolkitSlug, outcome: "connected" });

        return;
      }

      if (outcome.kind === "failed") {
        void finish({
          toolkitSlug,
          outcome: "failed",
          reason: `${toolkitName}: ${connectionStatusDisplay(outcome.status).label.toLowerCase()}`,
        });
      }
    },
  });

  const signIn = async () => {
    if (resolved || flow.isStarting) return;

    flowError = null;
    abandonWatch();

    const start = await flow.begin(toolkitSlug);

    if (!start.ok) {
      const reason = start.reason ?? `${toolkitName} could not be connected`;

      if (start.isTerminal) return await finish({ toolkitSlug, outcome: "failed", reason });

      flowError = reason;

      return;
    }

    if ("handedOffToProvider" in start) return;

    if (resolved) {
      flow.reset();

      return;
    }

    const started = await watchMutation.mutateAsync(start.connectedAccountId).catch(() => null);

    if (started === null) return;

    const { watchId: startedId } = started;

    if (resolved) {
      stopWatch(startedId);

      return;
    }

    watchId = startedId;
  };

  $effect(() => {
    if (activeConnection === undefined) return;

    untrack(() => {
      if (resolved || flow.isStarting || flow.isWaiting) return;

      void finish({ toolkitSlug, outcome: "alreadyConnected" });
    });
  });
</script>

<div class="flex flex-col gap-3 p-2">
  <div class="flex items-start gap-3">
    <ToolkitLogo slug={toolkitSlug} size="lg" class="mt-0.5" />
    <div class="flex min-w-0 flex-col gap-0.5">
      <p class="text-sm font-medium">
        Reintersect {agentNoun.title} would like to use {toolkitName}.
      </p>
      <p class="text-muted-foreground text-[13px]">{subtitle}</p>
    </div>
  </div>

  {#if flowError}
    <p class="text-destructive text-[13px]" role="alert">{flowError}</p>
  {/if}

  {#if flow.isWaiting}
    <p class="text-muted-foreground flex items-center gap-2 text-[13px]" aria-live="polite">
      <LoaderCircleIcon class="size-3.5 animate-spin" />
      Waiting for {toolkitName} to finish connecting
    </p>
  {/if}

  {#if flow.redirectUrl}
    <Button
      variant="outline"
      size="sm"
      class="justify-start text-[13px]"
      href={flow.redirectUrl}
      target="_blank"
      rel="noopener noreferrer"
    >
      <ExternalLinkIcon class="size-3.5" />
      Didn't open? Continue in a new tab
    </Button>
  {/if}

  <div class="flex items-center gap-2">
    <Button
      size="sm"
      disabled={flow.isStarting || resolved}
      onclick={() => void signIn()}
      class="rounded-full"
    >
      {#if flow.isStarting}
        <LoaderCircleIcon class="size-3.5 animate-spin" />
        Connecting
      {:else if flow.isWaiting}
        Sign in again
      {:else}
        Sign in
      {/if}
    </Button>
    <Button
      variant="ghost"
      size="sm"
      disabled={resolved}
      class="rounded-full"
      onclick={() => void finish(clientToolCancellations.createConnection(input))}
    >
      Cancel
    </Button>
  </div>
</div>
