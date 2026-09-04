<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { Button } from "@reintersect/ui";
  import { createMutation, useQueryClient } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { toast } from "svelte-sonner";
  import { createAuthQuery } from "$lib/components/authQuery";
  import SettingPartContainer from "$lib/components/ui/settings/SettingPartContainer.svelte";
  import { DomainJoinRPCClient, eq } from "$lib/effect";

  const authQuery = createAuthQuery();
  const queryClient = useQueryClient();

  const hidden = $derived(authQuery.data?.dismissedDomainJoinOffer ?? null);

  const clearMutation = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["restoreDomainJoinOffer", hidden?.organizationId],
      mutationFn: Effect.fnUntraced(function* () {
        const client = yield* DomainJoinRPCClient;

        const organizationId = hidden?.organizationId;
        if (!organizationId) return;

        return yield* client.RestoreDomainJoinOffer({ organizationId });
      }),
      onSuccess: async () => {
        await queryClient.invalidateQueries({ queryKey: ["authContext"] });
        await queryClient.refetchQueries({ queryKey: ["authContext"] });
      },
      onError: () => toast.error("Saving that choice didn't work. Try again."),
    }),
  );
</script>

{#if hidden}
  <SettingPartContainer title="Joining by email domain">
    <p class="text-sm text-muted-foreground">You hid the offer to join {hidden.name}.</p>

    <Button
      variant="outline"
      size="sm"
      class="mt-3"
      disabled={clearMutation.isPending}
      onclick={() => clearMutation.mutate(undefined)}
    >
      {#if clearMutation.isPending}
        <LoaderCircle class="mr-2 size-4 animate-spin" />
      {/if}
      Show it again
    </Button>
  </SettingPartContainer>
{/if}
