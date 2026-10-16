<script lang="ts">
  import type { ConnectionScope } from "@reintersect/backend/schema";
  import type { ClientToolProps } from "$lib/components/agents/parts/types";
  import ExternalLinkIcon from "@lucide/svelte/icons/external-link";
  import LoaderCircleIcon from "@lucide/svelte/icons/loader-circle";
  import {
    type CreateConnectionResult,
    connectionPurposeSentence,
  } from "@reintersect/background-jobs/ai/clientTools";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { createMutation, createQuery, useQueryClient } from "@tanstack/svelte-query";
  import { untrack } from "svelte";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import {
    ConnectionFlow,
    connectionStatusDisplay,
    connectionsQueryKey,
    internalToolkitSlug,
    presentToolkit,
    publicToolkitSlug,
    seedConnection,
    ToolkitPresentationIcon,
  } from "$lib/components/connections";
  import { useOrgPermissions } from "$lib/hooks";
  import { useAgentNoun } from "$lib/preferences";
  import {
    connectionsQueryOptions,
    stopConnectionWatchMutationOptions,
    toolkitQueryOptions,
    watchConnectionMutationOptions,
  } from "./connectionQueries";

  type AppConnectionOutput = Extract<CreateConnectionResult, { readonly toolkitSlug: string }>;

  interface Props extends ClientToolProps<"createConnection"> {
    toolkitSlug: string;
  }

  const { input, submit, skip, chatId, messageId, toolCallId, startedByMe, toolkitSlug }: Props =
    $props();

  const ctx = useAuthContext();
  const queryClient = useQueryClient();
  const agentNoun = useAgentNoun();
  const orgPermissions = useOrgPermissions();

  const isAdminOrOwner = $derived(orgPermissions.hasRole(["admin", "owner"]));

  const purpose = $derived(input.purpose);
  const providerToolkitSlug = $derived(internalToolkitSlug(toolkitSlug));

  let resolved = $state(false);
  let watchId = $state<string | null>(null);
  let flowError = $state<string | null>(null);

  const toolkitQuery = createQuery(() => toolkitQueryOptions(providerToolkitSlug));
  const connectionsQuery = createQuery(() => connectionsQueryOptions(ctx.memberId));

  const watchMutation = createMutation(() =>
    watchConnectionMutationOptions({
      chatId,
      messageId,
      toolCallId,
      toolkitSlug: providerToolkitSlug,
    }),
  );
  const stopMutation = createMutation(() => stopConnectionWatchMutationOptions());

  const toolkitName = $derived(
    toolkitQuery.data?.name ?? presentToolkit({ slug: toolkitSlug, name: toolkitSlug }).name,
  );
  const subtitle = $derived(connectionPurposeSentence({ toolkitName, purpose }));
  const activeConnection = $derived(
    connectionsQuery.data?.find(
      (connection) =>
        connection.toolkitSlug === providerToolkitSlug && connection.status === "ACTIVE",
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

  const finish = async (output: AppConnectionOutput) => {
    if (resolved) return;

    resolved = true;
    flow.reset();
    abandonWatch();

    const record = output.outcome === "cancelled" ? skip : submit;

    await record({ ...output, toolkitSlug: publicToolkitSlug(output.toolkitSlug) }).catch(
      () => undefined,
    );
  };

  let chosenScope = $state<ConnectionScope>("member");

  const flow = new ConnectionFlow({
    onSettled: (outcome) => {
      if (outcome.kind === "connected") {
        seedConnection(queryClient, connectionsQueryKey(ctx.memberId), {
          connectedAccountId: outcome.connectedAccountId,
          toolkitSlug: providerToolkitSlug,
          toolkitName,
          status: "ACTIVE",
          scope: outcome.scope,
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

  const signIn = async (scope: ConnectionScope = "member") => {
    if (resolved || flow.isStarting) return;

    flowError = null;
    chosenScope = scope;
    abandonWatch();

    const start = await flow.begin(providerToolkitSlug, scope);

    if (!start.ok) {
      const reason = start.reason ?? m.onboarding_tools_connect_failed({ toolkitName });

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
    if (!startedByMe || activeConnection === undefined) return;

    untrack(() => {
      if (resolved || flow.isStarting || flow.isWaiting) return;

      void finish({ toolkitSlug, outcome: "alreadyConnected" });
    });
  });
</script>

<div class="flex flex-col gap-3 p-2">
  <div class="flex items-center gap-3">
    <ToolkitPresentationIcon slug={toolkitSlug} name={toolkitName} size="lg" />
    <div class="flex min-w-0 flex-col gap-0.5">
      <p class="text-sm font-medium">
        {m.agents_create_connection_title({ nounTitle: agentNoun.title, toolkitName })}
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
      {m.agents_create_connection_waiting({ toolkitName })}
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
      {m.common_feedback_didnt_open_continue_in_new_tab()}
    </Button>
  {/if}

  <div class="flex items-center gap-2">
    {#if !startedByMe && activeConnection !== undefined}
      <Button
        size="sm"
        disabled={resolved}
        class="rounded-full"
        onclick={() => void finish({ toolkitSlug, outcome: "alreadyConnected" })}
      >
        {m.agents_create_connection_continue_with_existing({ toolkitName })}
      </Button>
    {:else}
      <Button
        size="sm"
        disabled={flow.isStarting || resolved}
        onclick={() => void signIn()}
        class="rounded-full"
      >
        {#if flow.isStarting && chosenScope === "member"}
          <LoaderCircleIcon class="size-3.5 animate-spin" />
          {m.common_status_connecting()}
        {:else if flow.pendingScope === "member"}
          {m.agents_create_connection_sign_in_again()}
        {:else}
          {m.common_actions_sign_in()}
        {/if}
      </Button>

      {#if isAdminOrOwner}
        <Button
          variant="outline"
          size="sm"
          disabled={flow.isStarting || resolved}
          class="rounded-full"
          onclick={() => void signIn("workspace")}
        >
          {#if flow.isStarting && chosenScope === "workspace"}
            <LoaderCircleIcon class="size-3.5 animate-spin" />
            {m.common_status_connecting()}
          {:else if flow.pendingScope === "workspace"}
            {m.agents_create_connection_sign_in_again()}
          {:else}
            {m.agents_create_connection_sign_in_for_workspace()}
          {/if}
        </Button>
      {/if}
    {/if}

    <Button
      variant="ghost"
      size="sm"
      disabled={resolved}
      class="rounded-full"
      onclick={() => void finish({ toolkitSlug, outcome: "cancelled" })}
    >
      {m.common_actions_cancel()}
    </Button>
  </div>
</div>
