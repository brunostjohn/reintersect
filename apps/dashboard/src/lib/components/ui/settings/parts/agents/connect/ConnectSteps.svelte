<script lang="ts">
  import type { ModelConnectOwner } from "@reintersect/backend/client";
  import type { ModelProvider } from "@reintersect/database";
  import type { ConnectOutcome } from "@reintersect/effect/schema";
  import KeyRound from "@lucide/svelte/icons/key-round";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import RotateCcw from "@lucide/svelte/icons/rotate-ccw";
  import TriangleAlert from "@lucide/svelte/icons/triangle-alert";
  import User from "@lucide/svelte/icons/user";
  import { m } from "@reintersect/copy/messages";
  import { Button, Stepper } from "@reintersect/ui";
  import { createMutation, useQueryClient } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { refreshAvailableModels } from "$lib/components/agents/composer";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { eq, ModelRPCClient } from "$lib/effect";
  import { ConnectFlowState, failureMessage } from "./connectFlow.svelte";
  import StepAuthorize from "./StepAuthorize.svelte";
  import StepDeviceCode from "./StepDeviceCode.svelte";
  import StepPasteCode from "./StepPasteCode.svelte";

  interface Props {
    provider: ModelProvider;
    owner: ModelConnectOwner;
    onConnected: (outcome: ConnectOutcome) => void;
  }

  const { provider, owner, onConnected }: Props = $props();

  const auth = useAuthContext();
  const queryClient = useQueryClient();

  const flowState = new ConnectFlowState();

  let outcome = $state<ConnectOutcome>("Added");

  const modelRefresh = createMutation(() => ({
    mutationKey: ["available-models", "refresh", auth.userId],
    mutationFn: () => refreshAvailableModels(queryClient, auth.userId),
  }));

  const refreshModels = () =>
    modelRefresh.mutate(undefined, { onSuccess: () => onConnected(outcome) });

  const handleConnected = (reported: ConnectOutcome) => {
    outcome = reported;

    if (owner === "workspace") onConnected(reported);
    else refreshModels();
  };

  const beginMutation = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["model-provider", "begin-oauth", provider, owner],
      mutationFn: Effect.fnUntraced(function* (preferredFlow: "Paste" | undefined) {
        const client = yield* ModelRPCClient;

        return yield* client.BeginOauth({ provider, preferredFlow, owner });
      }),
    }),
  );

  const begin = () =>
    beginMutation.mutate(flowState.preferredFlow === "Paste" ? "Paste" : undefined, {
      onSuccess: ({ flow }) => flowState.begun(flow),
      onError: (error) => flowState.fail(error),
    });

  $effect(() => {
    if (flowState.flow === null && !beginMutation.isPending && flowState.failure === null) begin();
  });

  const steps = $derived.by(() => {
    if (flowState.kind === "Device") {
      return [
        { step: 1, title: m.settings_agents_connect_step_enter_code(), icon: KeyRound },
        { step: 2, title: m.settings_agents_connect_step_approve(), icon: User },
      ];
    }

    const pasteTitle =
      flowState.flow?._tag === "Paste" && flowState.flow.callback === "DeadLoopback"
        ? m.settings_agents_connect_step_paste_address()
        : m.settings_agents_connect_step_paste_code();

    return [
      { step: 1, title: m.settings_agents_connect_step_authorize(), icon: User },
      { step: 2, title: pasteTitle, icon: KeyRound },
    ];
  });
</script>
<Stepper.Root step={flowState.step}>
  <Stepper.Nav orientation="horizontal" class="w-full px-1">
    {#each steps as item (item.step)}
      <Stepper.Item>
        <Stepper.Trigger class="flex flex-col items-center gap-1.5" disabled>
          <Stepper.Indicator class="z-10 size-7"> <item.icon /> </Stepper.Indicator>
          <Stepper.Title class="text-[11px] font-medium leading-none"> {item.title} </Stepper.Title>
        </Stepper.Trigger>
        <Stepper.Separator />
      </Stepper.Item>
    {/each}
  </Stepper.Nav>
  <div class="mt-6">
    {#if modelRefresh.isError}
      <div class="flex flex-col items-center gap-3 py-2 text-center" role="alert">
        <p class="text-sm text-muted-foreground">{m.settings_agents_connect_models_failed()}</p>
        <Button variant="outline" size="sm" onclick={refreshModels}>
          {m.common_actions_try_again()}
        </Button>
      </div>
    {:else if modelRefresh.isPending}
      <div
        class="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground"
        role="status"
      >
        <LoaderCircle class="size-4 animate-spin" aria-hidden="true" />
        {m.agents_model_menu_loading()}
      </div>
    {:else if flowState.isBlocked && flowState.failure}
      <div class="flex flex-col items-center gap-3 py-2 text-center">
        <div
          class="flex size-10 items-center justify-center rounded-full bg-destructive/10 text-destructive"
          aria-hidden="true"
        >
          <TriangleAlert class="size-5" />
        </div>
        <p class="max-w-[34ch] text-[13px] text-muted-foreground" role="alert">
          {failureMessage(flowState.failure)}
        </p>
        <Button variant="outline" size="sm" onclick={() => flowState.restart()}>
          <RotateCcw class="size-3.5" />
          {m.common_actions_start_again()}
        </Button>
      </div>
    {:else if flowState.flow === null}
      <div
        class="flex items-center justify-center gap-2 py-6 text-[13px] text-muted-foreground"
        aria-live="polite"
      >
        <LoaderCircle class="size-4 animate-spin" />
        {m.settings_agents_connect_getting_ready()}
      </div>
    {:else if flowState.flow._tag === "Device"}
      <StepDeviceCode
        {provider}
        {owner}
        flow={flowState.flow}
        step={flowState.step === 2 ? 2 : 1}
        onOpened={() => flowState.advance()}
        onConnected={handleConnected}
        onExpired={() => flowState.fail({ _tag: "ModelOauthSessionExpired" })}
        onFailure={(error) => flowState.fail(error)}
        onUseLinkInstead={() => flowState.fallBackToPaste()}
      />
    {:else if flowState.step === 1}
      <StepAuthorize {provider} flow={flowState.flow} onOpened={() => flowState.advance()} />
    {:else}
      <StepPasteCode
        {provider}
        {owner}
        flow={flowState.flow}
        failure={flowState.failure}
        onConnected={handleConnected}
        onFailure={(error) => flowState.fail(error)}
        onBack={() => flowState.back()}
      />
    {/if}
  </div>
</Stepper.Root>
