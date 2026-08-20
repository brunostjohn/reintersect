<script lang="ts">
  import type { ModelProvider } from "@reintersect/database";
  import type { MutatorResultDetails } from "@reintersect/database/zero";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { buttonVariants, ResponsiveDialog } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { useZero } from "@reintersect/zero-svelte";
  import { createMutation, useQueryClient } from "@tanstack/svelte-query";
  import { refreshAvailableModels } from "$lib/components/agents/modelQueries";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { useAgentNoun } from "$lib/preferences";
  import { standardErrorHandler } from "$lib/utils";
  import { providerDisplayName } from "./providerRow";

  interface Props {
    open?: boolean;
    provider: ModelProvider;
  }

  const z = useZero();
  const auth = useAuthContext();
  const queryClient = useQueryClient();
  const agentNoun = useAgentNoun();

  let { open = $bindable(false), provider }: Props = $props();

  const displayName = $derived(providerDisplayName(provider));

  const settleDisconnect = (result: MutatorResultDetails) => {
    if (result.type === "error") {
      standardErrorHandler("Failed to disconnect provider", result.error);

      return;
    }

    void refreshAvailableModels(queryClient, auth.userId);
  };

  const disconnectMutation = createMutation(() => ({
    mutationKey: ["ai", "disconnectProvider", provider],
    mutationFn: async () => {
      const { client, server } = z.mutate(mutators.ai.disconnectProvider({ provider }));

      await client;

      void server.then(settleDisconnect);
    },
    onSuccess: () => {
      open = false;
    },
  }));
</script>

<ResponsiveDialog.Root variant="alert" bind:open>
  <ResponsiveDialog.Content>
    <ResponsiveDialog.Header>
      <ResponsiveDialog.Title>Disconnect {displayName}?</ResponsiveDialog.Title>
      <ResponsiveDialog.Description>
        {agentNoun.title}
        runs will stop using your {displayName} subscription, and the credentials we stored are
        deleted. You can reconnect at any time.
      </ResponsiveDialog.Description>
    </ResponsiveDialog.Header>
    <ResponsiveDialog.Footer>
      <ResponsiveDialog.Cancel disabled={disconnectMutation.isPending}
        >Cancel</ResponsiveDialog.Cancel
      >
      <ResponsiveDialog.Action
        class={buttonVariants({ variant: "destructive" })}
        disabled={disconnectMutation.isPending}
        onclick={() => disconnectMutation.mutate()}
      >
        {#if disconnectMutation.isPending}
          <LoaderCircle class="size-4 animate-spin" />
          Please wait...
        {:else}
          Disconnect
        {/if}
      </ResponsiveDialog.Action>
    </ResponsiveDialog.Footer>
  </ResponsiveDialog.Content>
</ResponsiveDialog.Root>
