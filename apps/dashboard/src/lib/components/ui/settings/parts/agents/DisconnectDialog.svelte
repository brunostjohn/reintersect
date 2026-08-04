<script lang="ts">
  import type { ModelProvider } from "@reintersect/database";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { AlertDialog, buttonVariants } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { useZero } from "@reintersect/zero-svelte";
  import { createMutation } from "@tanstack/svelte-query";
  import { standardErrorHandlerFactory } from "$lib/utils";
  import { providerDisplayName } from "./providerRow";

  interface Props {
    open?: boolean;
    provider: ModelProvider;
  }

  const z = useZero();

  let { open = $bindable(false), provider }: Props = $props();

  const displayName = $derived(providerDisplayName(provider));

  const clientYeetMutation = createMutation(() => ({
    mutationKey: ["ai", "disconnectProvider", provider],
    mutationFn: async () => {
      const { client, server } = z.mutate(mutators.ai.disconnectProvider({ provider }));

      await client;

      server.catch(standardErrorHandlerFactory("Failed to disconnect provider"));
    },
    onSuccess: () => {
      open = false;
    },
  }));
</script>

<AlertDialog.Root bind:open>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title>Disconnect {displayName}?</AlertDialog.Title>
      <AlertDialog.Description>
        Agent runs will stop using your {displayName} subscription, and the credentials we stored
        are deleted. You can reconnect at any time.
      </AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel disabled={clientYeetMutation.isPending}>Cancel</AlertDialog.Cancel>
      <AlertDialog.Action
        class={buttonVariants({ variant: "destructive" })}
        disabled={clientYeetMutation.isPending}
        onclick={() => clientYeetMutation.mutate()}
      >
        {#if clientYeetMutation.isPending}
          <LoaderCircle class="size-4 animate-spin" />
          Please wait...
        {:else}
          Disconnect
        {/if}
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
