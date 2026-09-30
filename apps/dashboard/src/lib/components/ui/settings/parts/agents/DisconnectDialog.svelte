<script lang="ts">
  import type { ModelProvider } from "@reintersect/database";
  import type { MutatorResultDetails } from "@reintersect/database/zero";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { buttonVariants, ResponsiveDialog } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { useZero } from "@reintersect/zero-svelte";
  import { createMutation, useQueryClient } from "@tanstack/svelte-query";
  import { refreshAvailableModels } from "$lib/components/agents/composer";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { useAgentNoun } from "$lib/preferences";
  import { standardErrorHandler } from "$lib/utils";
  import { providerDisplayName } from "./providerRow";

  interface Props {
    open: boolean;
    id: string;
    provider: ModelProvider;
  }

  const z = useZero();
  const auth = useAuthContext();
  const queryClient = useQueryClient();
  const agentNoun = useAgentNoun();

  let { open = $bindable(), id, provider }: Props = $props();

  const displayName = $derived(providerDisplayName(provider));

  const settleDisconnect = (result: MutatorResultDetails) => {
    if (result.type === "error") {
      standardErrorHandler(m.settings_agents_disconnect_failed(), result.error);

      return;
    }

    void refreshAvailableModels(queryClient, auth.userId).catch((error) =>
      standardErrorHandler(m.agents_model_menu_unavailable(), error),
    );
  };

  const disconnectMutation = createMutation(() => ({
    mutationKey: ["ai", "disconnectProvider", id],
    mutationFn: async () => {
      const { client, server } = z.mutate(mutators.ai.disconnectProvider({ id }));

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
      <ResponsiveDialog.Title
        >{m.settings_agents_disconnect_title({ provider: displayName })}</ResponsiveDialog.Title
      >
      <ResponsiveDialog.Description>
        {m.settings_agents_disconnect_description({
          nounTitle: agentNoun.title,
          provider: displayName,
        })}
      </ResponsiveDialog.Description>
    </ResponsiveDialog.Header>
    <ResponsiveDialog.Footer>
      <ResponsiveDialog.Cancel disabled={disconnectMutation.isPending}
        >{m.common_actions_cancel()}</ResponsiveDialog.Cancel
      >
      <ResponsiveDialog.Action
        class={buttonVariants({ variant: "destructive" })}
        disabled={disconnectMutation.isPending}
        onclick={() => disconnectMutation.mutate()}
      >
        {#if disconnectMutation.isPending}
          <LoaderCircle class="size-4 animate-spin" />
          {m.settings_agents_disconnecting()}
        {:else}
          {m.common_actions_disconnect()}
        {/if}
      </ResponsiveDialog.Action>
    </ResponsiveDialog.Footer>
  </ResponsiveDialog.Content>
</ResponsiveDialog.Root>
