<script lang="ts">
  import type { ModelProvider } from "@reintersect/database";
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
    onConnected: () => void;
  }

  const { provider, onConnected }: Props = $props();

  const auth = useAuthContext();
  const queryClient = useQueryClient();

  const state = new ConnectFlowState();

  const handleConnected = () => {
    void refreshAvailableModels(queryClient, auth.userId);
    onConnected();
  };

  const beginMutation = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["model-provider", "begin-oauth", provider],
      mutationFn: Effect.fnUntraced(function* (preferredFlow: "Paste" | undefined) {
        const client = yield* ModelRPCClient;

        return yield* client.BeginOauth({ provider, preferredFlow });
      }),
    }),
  );

  const begin = () =>
    beginMutation.mutate(state.preferredFlow === "Paste" ? "Paste" : undefined, {
      onSuccess: ({ flow }) => state.begun(flow),
      onError: (error) => state.fail(error),
    });

  $effect(() => {
    if (state.flow === null && !beginMutation.isPending && state.failure === null) begin();
  });

  const steps = $derived.by(() => {
    if (state.kind === "Device") {
      return [
        { step: 1, title: m.settings_agents_connect_step_enter_code(), icon: KeyRound },
        { step: 2, title: m.settings_agents_connect_step_approve(), icon: User },
      ];
    }

    const pasteTitle =
      state.flow?._tag === "Paste" && state.flow.callback === "DeadLoopback"
        ? m.settings_agents_connect_step_paste_address()
        : m.settings_agents_connect_step_paste_code();

    return [
      { step: 1, title: m.settings_agents_connect_step_authorize(), icon: User },
      { step: 2, title: pasteTitle, icon: KeyRound },
    ];
  });
</script>
<Stepper.Root step={state.step}>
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
    {#if state.isBlocked && state.failure}
      <div class="flex flex-col items-center gap-3 py-2 text-center">
        <div
          class="flex size-10 items-center justify-center rounded-full bg-destructive/10 text-destructive"
          aria-hidden="true"
        >
          <TriangleAlert class="size-5" />
        </div>
        <p class="max-w-[34ch] text-[13px] text-muted-foreground" role="alert">
          {failureMessage(state.failure)}
        </p>
        <Button variant="outline" size="sm" onclick={() => state.restart()}>
          <RotateCcw class="size-3.5" />
          {m.common_actions_start_again()}
        </Button>
      </div>
    {:else if state.flow === null}
      <div
        class="flex items-center justify-center gap-2 py-6 text-[13px] text-muted-foreground"
        aria-live="polite"
      >
        <LoaderCircle class="size-4 animate-spin" />
        {m.settings_agents_connect_getting_ready()}
      </div>
    {:else if state.flow._tag === "Device"}
      <StepDeviceCode
        {provider}
        flow={state.flow}
        step={state.step === 2 ? 2 : 1}
        onOpened={() => state.advance()}
        onConnected={handleConnected}
        onExpired={() => state.fail({ _tag: "ModelOauthSessionExpired" })}
        onFailure={(error) => state.fail(error)}
        onUseLinkInstead={() => state.fallBackToPaste()}
      />
    {:else if state.step === 1}
      <StepAuthorize {provider} flow={state.flow} onOpened={() => state.advance()} />
    {:else}
      <StepPasteCode
        {provider}
        flow={state.flow}
        failure={state.failure}
        onConnected={handleConnected}
        onFailure={(error) => state.fail(error)}
        onBack={() => state.back()}
      />
    {/if}
  </div>
</Stepper.Root>
